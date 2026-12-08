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

From the repository root, run the following commands with Node 22 or 24.

```sh
cd unt-grade-distribution
npm ci
npm run graph
```

Open `build/dependencies.svg` in a browser. An arrow points from the importing module to its dependency. Click a module to open its source file. The graph includes TypeScript types and dynamic imports under `src/`. Next.js routing, HTTP requests, and filesystem reads appear in the table above.

To follow one part of the site, pass a path pattern. This example writes the MCP handler and its neighbors within two import steps to `build/dependencies-focused.svg`.

```sh
npm run graph -- 'src/app/api/mcp'
```

[dependency-cruiser](https://github.com/sverweij/dependency-cruiser) resolves imports using the application's TypeScript configuration. Viz.js renders the result locally.
