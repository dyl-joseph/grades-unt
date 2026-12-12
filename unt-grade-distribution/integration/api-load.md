# Grade API load check

The median warm course lookup fell from **68.7 ms to 8.9 ms** in five local rounds with 16 concurrent clients. Each build handled 4,000 measured requests, all with the expected responses, 4,000 quota checks and 800 search inserts. The test used local services. It cannot predict a production traffic ceiling.

## Reproduce

From the repository root, export the original implementation and run the [load test](api-load.mjs). The script installs dependencies and builds both versions in temporary directories. Use a trusted baseline because the script runs its build commands.

```sh
baseline=$(mktemp -d)
git archive 936d05d189f3f7744e0bc0e5dd45923de58fbeaf unt-grade-distribution | tar -x -C "$baseline"
node unt-grade-distribution/integration/api-load.mjs "$baseline/unt-grade-distribution" > results.jsonl
```

The test ran on an 18-core Apple M5 Pro with 48 GiB of memory, Node 24.21.0 and Rust 1.100.1. Both standalone servers used the same public manifest plus 161 synthetic courses encrypted at 200,000 PBKDF2 iterations. A local HTTPS fixture validated the Redis and Supabase requests. The [Redis integration test](rate-limit-redis.test.ts) checks the actual Lua transaction separately.

Each server handled 32 warm-up requests. Each subsequent round ran the baseline and then the new build. The table shows each round's median response time in milliseconds, including reading and checking the response.

| Request | Count per round | Original | Rust |
| --- | ---: | --- | --- |
| Same course, alternating pages | 128 | 71.2, 71.5, 60.7, 68.7, 63.6 | 13.6, 8.9, 7.8, 7.7, 9.2 |
| Previously unread courses | 32 | 74.4, 69.3, 70.6, 74.6, 78.6 | 58.8, 57.8, 58.9, 59.1, 62.2 |
| Catalog search | 160 | 18.9, 15.6, 16.7, 15.0, 16.9 | 11.3, 7.9, 10.4, 7.2, 8.2 |
| Instructor page | 160 | 11.5, 9.3, 10.9, 8.8, 13.1 | 10.6, 7.5, 10.2, 7.2, 8.1 |
| Search log | 160 | 8.0, 7.0, 7.1, 6.2, 7.5 | 7.6, 7.4, 8.2, 6.7, 7.8 |
| Protected blob | 160 | 4.4, 3.1, 3.5, 3.0, 3.6 | 4.0, 3.1, 4.4, 3.0, 3.2 |

## What limited the run

Separate CPU profiles showed the original server deriving 128 keys for 128 warm requests and using about four cores. The new store reuses authenticated course data. Its warm run kept the Node event loop busy while the client used about a quarter of a core. Much of the gain comes from avoiding repeated decryption. The test changes the implementation and cache together.

Warm throughput rose from a median 218 requests per second (207–240) to 1,644 (1,081–2,003). For previously unread courses the median of the five p99s fell from 104.2 ms (82.7–131.6) to 67.2 ms (64.0–69.0). With 32 cold samples per round, p99 is the slowest request in that round. Instructor, logging and blob latency ranges overlapped, so this run cannot establish a speed change for them.

The final untimed check calls the native reader directly. It requires every page to succeed on the first attempt when 1,024 callers request one cold course and when 512 callers request 160 cold courses.
