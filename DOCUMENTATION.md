# How UNT Grades serves a grade lookup

The website and its read-only MCP server share one dataset in `unt-grade-distribution/public/encrypted/`. Each manifest entry identifies a course, its instructors, and its encrypted grade file. A search needs the manifest. A course breakdown also needs the corresponding blob and decryption metadata.

| Entry point | Where to follow the code | Data it reads or writes |
| --- | --- | --- |
| Website search | `src/components/SearchBar.tsx` calls `searchManifest` in `src/lib/encryptedData.ts`. | The browser fetches the manifest and searches it locally. |
| Course, instructor, and compare pages | The client components in `src/app/` call `loadCourseByCode` or `loadInstructorSections`. | The browser fetches matching blobs and decrypts them with WebCrypto and `NEXT_PUBLIC_DATA_KEY`. |
| Saved courses and PDF export | `src/context/SavedCoursesContext.tsx` persists selections. The cart calls `src/lib/pdf.ts` for export. | The browser reads saved courses from local storage. |
| MCP grade tools | `src/app/api/mcp/route.ts` registers the tools. `src/lib/mcp-data.ts` reads the manifest and decrypts course data on the server. | The MCP server reads local files from the same deployed dataset. |
| Search logging | `src/app/api/search-log/route.ts` accepts site and compare selections. | When configured, the server inserts an event through Supabase REST. Instructor searches omit identifying text. |
| Request limits | `src/proxy.ts` calls `src/lib/rate-limit.ts` before serving protected requests. | Redis tracks request counts for encrypted assets, MCP, and logging. |

All source paths in the table are relative to `unt-grade-distribution/`. For the CSV inputs, blob format, and encryption command, see [data preparation](unt-grade-distribution/ENCRYPT_README.md). For deployment, see the [MCP setup](unt-grade-distribution/README.md#mcp-server) and [request limits](unt-grade-distribution/RATE_LIMITS.md).

## Generate the import graph

Install [Graphviz](https://graphviz.org/download/) so its `dot` command is on your PATH. On macOS you can run `brew install graphviz`. Then run these commands from the repository root.

```sh
cd unt-grade-distribution
npm ci
npm run graph
```

Open `dependency-graph.html` in a browser. Hover over a module to highlight its imports and callers. Right-click to keep the highlight. Arrows point from an importing module to its dependency.

The npm command runs [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) with its built-in `dot-webpage` reporter. Its [configuration](unt-grade-distribution/.dependency-cruiser.json) resolves TypeScript aliases, includes type imports, and excludes tests. For the HTTP and filesystem connections that an import graph cannot show, see the table above.

This command focuses the graph on imports within two steps of the MCP handler.

```sh
npm run graph -- --focus src/app/api/mcp --focus-depth 2 --output-to dependency-graph-mcp.html
```
