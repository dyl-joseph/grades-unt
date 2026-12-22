import { createHash } from "node:crypto";
import { limitGroup as classifyPath, normalizeClientIp, rateLimitResult, type LimitGroup, type LimitResult } from "@unt-grades/api";
import { NO_STORE_HEADERS } from "./no-store";
import { assertRedisUrl, quotas, redisCredentials, type Environment } from "./rate-limit-config";
import { readBoundedText } from "./request-body";

export type Bucket = { key: string; limit: number; windowMs: number };
export interface LimitStore { consume(buckets: Bucket[]): Promise<LimitResult> }

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export function limitGroup(pathname: string): LimitGroup | null {
  try { pathname = decodeURIComponent(pathname); } catch { return null; }
  return classifyPath(pathname);
}

export function clientIdentity(headers: Headers, env: Environment): string {
  const trustedHeader = env.VERCEL === "1" ? "x-vercel-forwarded-for" : env.RATE_LIMIT_TRUSTED_IP_HEADER?.trim();
  if (trustedHeader) {
    const ip = normalizeClientIp(headers.get(trustedHeader));
    if (!ip) throw new Error("Trusted client IP is unavailable");
    return ip;
  }
  if (env.NODE_ENV === "production") throw new Error("Trusted client IP is not configured");
  return "local-development";
}

export function requestBuckets(headers: Headers, group: LimitGroup, env: Environment): Bucket[] {
  const ip = createHash("sha256").update(clientIdentity(headers, env)).digest("hex");
  const namespace = env.RATE_LIMIT_NAMESPACE?.trim() || "unt-grades";
  // One hash tag keeps this request's atomic operation in one Redis cluster slot.
  const prefix = `${namespace}:{${ip}}:${group}`;
  const { minute, hour } = quotas(group, env);
  return [
    { key: `${prefix}:minute`, limit: minute, windowMs: MINUTE },
    { key: `${prefix}:hour`, limit: hour, windowMs: HOUR },
  ];
}

export const CONSUME_SCRIPT = `
local remaining = 2147483647
local retry = 0
for i, key in ipairs(KEYS) do
  local count = tonumber(redis.call('GET', key) or '0')
  local limit = tonumber(ARGV[(i - 1) * 2 + 1])
  local ttl = redis.call('PTTL', key)
  if count >= limit then
    if ttl < 0 then ttl = tonumber(ARGV[(i - 1) * 2 + 2]) end
    retry = math.max(retry, math.max(1, ttl))
  end
end
if retry > 0 then return {0, 0, retry} end
for i, key in ipairs(KEYS) do
  local count = redis.call('INCR', key)
  local window = tonumber(ARGV[(i - 1) * 2 + 2])
  if count == 1 or redis.call('PTTL', key) < 0 then redis.call('PEXPIRE', key, window) end
  remaining = math.min(remaining, tonumber(ARGV[(i - 1) * 2 + 1]) - count)
end
return {1, remaining, 0}
`;

export class RedisLimitStore implements LimitStore {
  constructor(private url: string, private token: string, private request: typeof fetch = fetch) {
    assertRedisUrl(url);
  }

  async consume(buckets: Bucket[]): Promise<LimitResult> {
    const deadline = AbortSignal.timeout(2_000);
    const response = await this.request(this.url.replace(/\/$/, ""), {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
      body: JSON.stringify([
        "EVAL", CONSUME_SCRIPT, buckets.length, ...buckets.map(({ key }) => key),
        ...buckets.flatMap(({ limit, windowMs }) => [limit, windowMs]),
      ]),
      cache: "no-store",
      signal: deadline,
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new Error("Rate-limit store is unavailable");
    }
    const reply = await readBoundedText(response, 4096, deadline);
    return rateLimitResult(reply, Math.min(...buckets.map(({ limit }) => limit)));
  }
}

export class MemoryLimitStore implements LimitStore {
  private entries = new Map<string, { count: number; resetAt: number }>();
  private nextExpiry = Infinity;
  constructor(private now = Date.now, private capacity = 10_000) {}

  async consume(buckets: Bucket[]): Promise<LimitResult> {
    const now = this.now();
    // Check only the requested keys on the hot path. Sweep other expired
    // counters when space is needed, at most once per expiry under load.
    let retryAfter = 0;
    for (const { key, limit } of buckets) {
      const entry = this.entries.get(key);
      if (entry && entry.resetAt <= now) this.entries.delete(key);
      else if (entry && entry.count >= limit) retryAfter = Math.max(retryAfter, Math.ceil((entry.resetAt - now) / 1000));
    }
    if (retryAfter) return { allowed: false, remaining: 0, retryAfter };
    const needed = buckets.filter(({ key }) => !this.entries.has(key)).length;
    if (this.entries.size + needed > this.capacity && now >= this.nextExpiry) {
      this.nextExpiry = Infinity;
      for (const [key, value] of this.entries) {
        if (value.resetAt <= now) this.entries.delete(key);
        else this.nextExpiry = Math.min(this.nextExpiry, value.resetAt);
      }
    }
    if (this.entries.size + needed > this.capacity) throw new Error("Memory rate-limit store is full");
    let remaining = Infinity;
    for (const { key, limit, windowMs } of buckets) {
      const entry = this.entries.get(key) ?? { count: 0, resetAt: now + windowMs };
      entry.count++;
      this.entries.set(key, entry);
      this.nextExpiry = Math.min(this.nextExpiry, entry.resetAt);
      remaining = Math.min(remaining, limit - entry.count);
    }
    return { allowed: true, remaining, retryAfter: 0 };
  }
}

const localStore = new MemoryLimitStore();
function configuredStore(env: Environment): LimitStore {
  const redis = redisCredentials(env);
  return redis ? new RedisLimitStore(redis.url, redis.token) : localStore;
}

export async function checkRequestLimit(
  request: Request,
  env: Environment = process.env,
  store?: LimitStore,
): Promise<{ group: LimitGroup | null; headers: Headers; rejection?: Response }> {
  const group = limitGroup(new URL(request.url).pathname);
  const headers = new Headers();
  if (!group || request.method === "OPTIONS") return { group, headers };
  try {
    const buckets = requestBuckets(request.headers, group, env);
    const result = await (store ?? configuredStore(env)).consume(buckets);
    headers.set("X-RateLimit-Remaining", String(result.remaining));
    if (result.allowed) return { group, headers };
    for (const [name, value] of Object.entries(NO_STORE_HEADERS)) headers.set(name, value);
    headers.set("Retry-After", String(result.retryAfter));
    return { group, headers, rejection: Response.json({ error: "Rate limit exceeded. Please retry later." }, { status: 429, headers }) };
  } catch {
    for (const [name, value] of Object.entries(NO_STORE_HEADERS)) headers.set(name, value);
    headers.set("Retry-After", "30");
    return { group, headers, rejection: Response.json({ error: "Request protection is temporarily unavailable. Please retry later." }, { status: 503, headers }) };
  }
}
