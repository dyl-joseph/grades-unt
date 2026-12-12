# Data access rate limits

`src/proxy.ts` charges every `/api/mcp`, `/api/search-log` and `/encrypted/*` request against per-IP minute and hour budgets kept in a shared Redis counter. The default budgets live in `DEFAULTS` in `src/lib/rate-limit-config.ts`. Override a group with `RATE_LIMIT_<GROUP>_PER_MINUTE` and `RATE_LIMIT_<GROUP>_PER_HOUR`.

## Before deploying

**Set these server-only variables in both preview and production.** Vercel builds fail without them, and production returns 503 if Redis is missing or unreachable.

- `RATE_LIMIT_REDIS_REST_URL`: HTTPS endpoint of a Redis REST service that supports `EVAL`, such as Upstash.
- `RATE_LIMIT_REDIS_REST_TOKEN`: its write token. Store it as a hosting secret, never in a `NEXT_PUBLIC_` variable.
- `RATE_LIMIT_NAMESPACE` (optional, default `unt-grades`): use a separate namespace for preview, and the same one for every production alias. Changing it resets all quotas.

## Self-hosting

On Vercel the client IP comes only from `x-vercel-forwarded-for`. Anywhere else, set `RATE_LIMIT_TRUSTED_IP_HEADER` to a header your reverse proxy **overwrites**, and block direct access to the origin; otherwise callers can spoof their identity. Any CDN in front must run the limiter before its cache, and serving `public/encrypted` from a separate host bypasses the limits entirely.

## Operating notes

- The proxy sends both counters in one atomic Redis transaction. The 2-second deadline includes reading the response. A missing, malformed or oversized reply (over 4 KiB) returns an uncacheable 503. Rust canonicalizes IPv4-mapped addresses and groups IPv6 clients by /64. The Redis key uses the same SHA-256 client digest across deployments.

- Everyone behind one campus Wi-Fi or NAT shares a quota, so tune the budgets against real demand. IP limits cannot tell a busy campus from a scraper, or stop distributed scraping.
- Each charged request is one Redis REST call, but Upstash bills each command the Lua script runs (about 9 per accepted request). See [command accounting](https://upstash.com/docs/redis/sdks/ratelimit-ts/costs).
- `NEXT_PUBLIC_DATA_KEY` ships to the browser, and the MCP endpoint returns plaintext within its quota. These limits slow extraction; they are not authorization.
