import type { LimitGroup } from "@unt-grades/api";

export type Environment = Record<string, string | undefined>;

const DEFAULTS: Record<LimitGroup, [number, number]> = {
  manifest: [120, 1_200],
  data: [600, 6_000],
  mcp: [60, 600],
  log: [60, 600],
};

function positiveInteger(value: string | undefined, fallback: number) {
  if (value === undefined) return fallback;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1) throw new Error("Invalid rate-limit configuration");
  return number;
}

export function quotas(group: LimitGroup, env: Environment) {
  const [minute, hour] = DEFAULTS[group];
  const name = group.toUpperCase();
  return {
    minute: positiveInteger(env[`RATE_LIMIT_${name}_PER_MINUTE`], minute),
    hour: positiveInteger(env[`RATE_LIMIT_${name}_PER_HOUR`], hour),
  };
}

export function redisCredentials(env: Environment) {
  // Existing Upstash credentials must not enable network calls during the pause.
  const store = env.RATE_LIMIT_STORE?.trim() ?? "memory";
  if (store === "memory") return null;
  if (store !== "redis") throw new Error("Invalid rate-limit store");

  const url = env.RATE_LIMIT_REDIS_REST_URL?.trim();
  const token = env.RATE_LIMIT_REDIS_REST_TOKEN?.trim();
  if (!url || !token) throw new Error("Shared rate-limit store is not configured");
  return { url, token };
}

export function assertRedisUrl(url: string) {
  if (new URL(url).protocol !== "https:") throw new Error("Rate-limit Redis REST URL must use HTTPS");
}

export function assertVercelRateLimitConfiguration(env: Environment = process.env) {
  if (env.VERCEL !== "1") return;
  const redis = redisCredentials(env);
  if (redis) assertRedisUrl(redis.url);
  for (const group of Object.keys(DEFAULTS) as LimitGroup[]) quotas(group, env);
}
