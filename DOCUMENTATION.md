# How UNT Grades serves a grade lookup

The website and its read-only MCP server share one dataset in `unt-grade-distribution/public/encrypted/`. Each manifest entry identifies a course, its instructors, and its encrypted grade file. A search needs the manifest. A course breakdown also needs the corresponding blob and decryption metadata.

| Entry point | Where to follow the code | Data it reads or writes |
| --- | --- | --- |
| Website search | `src/components/SearchBar.tsx` calls `searchManifest` in `src/lib/encryptedData.ts`. | The browser fetches the manifest. `src/lib/manifest.ts` handles matching and ranking for the website. |
| Course, instructor, and compare pages | The client components in `src/app/` call `loadCourseByCode` or `loadInstructorSections`. | The browser fetches matching blobs and decrypts them with WebCrypto and `NEXT_PUBLIC_DATA_KEY`. |
| Saved courses and PDF export | `src/context/SavedCoursesContext.tsx` persists selections. The cart calls `src/lib/pdf.ts` for export. | The browser reads saved courses from local storage. |
| MCP grade tools | `src/app/api/mcp/route.ts` accepts one message. `tools.ts` registers the SDK tools and calls the Rust `GradeData` binding. | The MCP server reads local files from the same deployed dataset. |
| Search logging | `src/app/api/search-log/route.ts` accepts site and compare selections. `rust/src/event.rs` selects the fields to store. | When configured, the server inserts an event through Supabase REST. Instructor searches omit identifying text. |
| Request limits | `src/proxy.ts` runs before protected requests. `rust/src/policy.rs` classifies paths, normalizes IPs and validates the Redis decision. | In-memory counters track encrypted assets, MCP, and logging per instance. Shared Redis counters are opt-in. |

All source paths in the table are relative to `unt-grade-distribution/`. For the CSV inputs, blob format, and encryption command, see [data preparation](unt-grade-distribution/ENCRYPT_README.md). For deployment, see the [MCP setup](unt-grade-distribution/README.md#mcp-server) and [request limits](unt-grade-distribution/RATE_LIMITS.md).

## Server data flow

Next loads the local Node-API addon from `@unt-grades/api`. The generated TypeScript declarations describe the functions in [lib.rs](unt-grade-distribution/rust/src/lib.rs). Routes own HTTP headers, deadlines, the MCP protocol and credentialed network calls. Rust owns the grade data and search-event payloads. Neither API imports the browser's fetch or WebCrypto code.

Send UTF-8 JSON of at most 32 KiB to MCP or 4 KiB to search logging. Both routes reject unpaired Unicode surrogates, numbers outside the finite double range and excessively nested objects or arrays with HTTP 400. Earlier versions let some of these inputs reach the SDK or database. Oversized requests return 413.

- [catalog.rs](unt-grade-distribution/rust/src/catalog.rs) builds a read-only index once per store. It preserves manifest order for instructor pages, ranks up to eight hits per group and uses ICU to break ties. Search works without a data key.
- [store.rs](unt-grade-distribution/rust/src/store.rs) shares concurrent reads of the same blob and key fingerprint. It caches successful courses with a 16 MiB weight budget per store. The budget covers estimated course sizes. It excludes the catalog, in-flight work, allocator overhead and Next itself.
- [course.rs](unt-grade-distribution/rust/src/course.rs) authenticates and decrypts the blob, filters sections, sorts semesters and computes totals before slicing a page. File reads and key derivation run on up to four blocking workers outside Node's I/O pool.

Warm pages skip the queue. After the catalog loads, a cold read waits for a worker before opening files or allocating decryption buffers. Requests for the same course and key share that work. Each store admits up to 4,096 cold callers, including those waiting for a shared result. A full queue or a 30-second wait returns a retryable tool error. An active file read or decryption keeps its worker until it finishes.

The [MCP route](unt-grade-distribution/src/app/api/mcp/route.ts) requests a [60-second function limit](https://vercel.com/docs/functions/configuring-functions/duration). This leaves time for the upload, catalog initialization and error response. A shorter client or upstream timeout can still end the request first.

The proxy charges each MCP request, including cache hits. A new deployment starts with an empty cache. The [load test](unt-grade-distribution/integration/api-load.md) covers both warm and cold reads.

## Inspect the import graph

Open the [full import graph](unt-grade-distribution/dependency-graph.html) or the [MCP import graph](unt-grade-distribution/dependency-graph-mcp.html) in a browser. Hover over a module to highlight its imports and callers. Right-click to keep the highlight. Each arrow points from an importing module to its dependency. The graphs cover `src/`. The Rust modules behind the addon are listed above.

### Generate interactive HTML

Install [Graphviz](https://graphviz.org/download/) so its `dot` command is on your PATH. On macOS you can run `brew install graphviz`. Then run these commands from the repository root.

```sh
cd unt-grade-distribution
npm ci
npm run graph
npm run graph:mcp
```
