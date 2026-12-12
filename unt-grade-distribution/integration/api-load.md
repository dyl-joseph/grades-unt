# Grade API load check

The median warm course lookup fell from **71.6 ms to 8.2 ms** in five local rounds with 16 concurrent clients. Each build handled 4,000 measured requests, all with the expected responses, 4,000 quota checks and 800 search inserts. The test used local services. It cannot predict a production traffic ceiling.

The [recorded results](api-load-results.json) include every HTTP round, the memory samples and the outcomes of the additional stress checks. The HTTP comparison used the code in `936d05d1` and `b4c70c34`. The later MCP function limit was checked separately.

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
| Same course, alternating pages | 128 | 75.4, 72.2, 67.0, 70.0, 71.6 | 13.7, 8.7, 8.2, 7.7, 6.5 |
| Previously unread courses | 32 | 76.2, 93.2, 73.7, 78.8, 77.5 | 59.0, 57.3, 58.9, 59.0, 59.0 |
| Catalog search | 160 | 19.0, 15.3, 15.5, 14.8, 14.1 | 11.6, 7.5, 7.1, 6.9, 6.9 |
| Instructor page | 160 | 11.8, 9.8, 9.2, 8.6, 8.7 | 10.2, 7.7, 6.9, 6.7, 6.8 |
| Search log | 160 | 8.5, 7.2, 6.8, 6.9, 6.4 | 7.5, 7.5, 6.7, 6.8, 6.2 |
| Protected blob | 160 | 4.2, 3.3, 3.1, 2.9, 2.8 | 4.3, 3.2, 3.2, 2.9, 2.9 |

## What limited the run

Separate CPU profiles showed the original server deriving 128 keys for 128 warm requests and using about four cores. The new store reuses authenticated course data. Its warm run kept the Node event loop busy while the client used about a quarter of a core. Much of the gain comes from avoiding repeated decryption. The test changes the implementation and cache together.

Warm throughput rose from a median 206 requests per second (195–210) to 1,661 (1,075–2,297). For previously unread courses the median of the five p99s fell from 124.1 ms (105.9–143.3) to 65.0 ms (63.7–68.5). With 32 cold samples per round, p99 is the slowest request in that round. Instructor, logging and blob latency ranges overlapped, so this run cannot establish a speed change for them.

The final untimed check calls the native reader directly. It requires every page to succeed on the first attempt when 1,024 callers request one cold course and when 512 callers request 160 cold courses.

## Overload behavior

Each store limits pending cold callers to 4,096, enough for one request per course in the 3,664-entry manifest. Four workers decrypt at a time. A full queue or a 30-second wait returns a retryable tool error. The [store tests](../rust/src/store.rs) exercise both cases with a paused clock and check that another read can proceed afterward.

In a separate local stress test, one course was warm and the other 3,663 synthetic courses all loaded on the first try, both with 512 callers and with all 3,663 at once. Sending 6,144 concurrent reads exceeded the limit. Of those, 4,104 completed and 2,040 needed a retry. All retries succeeded at a concurrency of 64. These calls went directly to the native reader and are excluded from the HTTP timings above.

The full sweep ran on the Mac. The Amazon Linux 2023 check used an emulated x86-64 container with three CPUs and 5 GiB of memory. It passed both smaller native bursts. A host with less CPU time may need retries well before the queue fills.

For a separate deadline check, four named pipes stalled metadata reads in a fresh standalone server. All four callers received retryable MCP errors after about 30 seconds. A warm page still loaded. A fifth cold call waited until the pipes were released, then completed along with all four retries. The timeout ends the caller's wait. A running worker keeps its slot until its file read or decryption finishes.

The production build recorded a 60-second limit for `/api/mcp`. Another 4,000 HTTP requests passed with that setting. A live deployment and any shorter client deadlines remain unverified.

## Memory checks

A separate run repeated the HTTP workload for 200 rounds, stopping the cold batches after round five. All 153,760 measured requests succeeded. After forcing garbage collection every five rounds, the server's resident memory ranged from 336 to 407 MB. The last six samples stayed between 347 and 349 MB. These samples include Next.js and the native addon. They cannot rule out a slow leak.

Two local AddressSanitizer builds exercised the same 102 API tests, 20,000 generated inputs and both native bursts. One instrumented Rust and its standard library, excluding the macOS module registration pointers. The other instrumented the crypto library's C code. Neither run instrumented Node itself or assembly.
