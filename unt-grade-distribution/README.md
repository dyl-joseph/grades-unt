# UNT Grade Distribution

Next.js app for browsing UNT grade distributions by course and instructor. Pages read the encrypted static data in `public/encrypted/` (see [ENCRYPT_README.md](ENCRYPT_README.md)). The [architecture guide](../DOCUMENTATION.md) follows a lookup through the code.

## MCP server

The deployment serves a read-only Streamable HTTP MCP endpoint at `https://untgrades.app/api/mcp`. Its tools, inputs and paging limits are listed in [`public/llms.txt`](public/llms.txt), which a test keeps in sync with the endpoint. Set `NEXT_PUBLIC_DATA_KEY` in the Vercel project to the key the deployed data was encrypted with.

## Request protection

Rate limits currently run in memory per server instance. Set `RATE_LIMIT_STORE=redis` with valid credentials to restore shared counters. See [RATE_LIMITS.md](RATE_LIMITS.md).

## Getting started

Use Node 22 or 24, rustup and a C compiler. The first Rust build installs the [pinned toolchain](rust/rust-toolchain.toml), including rustfmt and Clippy. Set `NEXT_PUBLIC_DATA_KEY` in `.env` to the key used for the local blobs.

```sh
npm ci
npm run dev
```

Development, build and test commands compile the addon for the host. After a Rust edit, restart `npm run dev`. Run `npm run build:api` to regenerate the binary and types before using TypeScript tools directly. Run `../scripts/ci-local.sh` for lint, Rust and Node tests, and the production build.

Vercel uses [tools/vercel-build.sh](tools/vercel-build.sh) to build with Rust 1.100.1 on the deployment host. The script verifies the rustup installer by SHA-256 on Linux x86-64 or arm64 if rustup is missing. A missing or incompatible binary fails the build. Deploy a new build when the encrypted dataset changes.

## Testing under load

See the [measured results and reproduction steps](integration/api-load.md) for the Rust migration.

```sh
npm run test:load
```

This needs OpenSSL with `req -addext`. The harness builds in a temporary directory, moves the standalone output away from the source tree, and runs it on loopback. It uses the public catalog, 161 synthetic encrypted courses and local HTTPS fixtures for Redis REST and Supabase. It checks both the default in-memory limits and the opt-in Redis path without production credentials. Run `npm run test:redis` separately with `REDIS_TEST_CONTAINER` set to an isolated Redis 7.4 container ID to test the Lua transaction.

For a comparison, pass the app directory of a trusted baseline checkout to `node integration/api-load.mjs /path/to/baseline/unt-grade-distribution`. The harness alternates five rounds per build with 16 concurrent clients. Each JSON line reports counts, requests per second and latency percentiles in milliseconds. Round zero warms the process. Any incorrect response, quota count or log row fails the run. Separate native bursts require every read to succeed for 1,024 callers on one cold course and 512 callers across 160 cold courses.
