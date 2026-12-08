# MCP grade lookups

An MCP client can discover the grade tools and request search results, section grades, and an instructor's courses.

## Sub-features

- `mcp-discovery` initialize the server and list its tools.
- `mcp-lookups` call all three tools against the same encrypted dataset as the browser.

## How to get to it (user POV)

Connect a Streamable HTTP MCP client to `/api/mcp` on the verification server. The production endpoint is advertised by the site; this journey uses the local fixture.

## Driving it with Playwright

Preconditions: The local server has the same decryption key as the fixture encryptor.

Run the launcher with `--grep '@doctor|@mcp'`. The HTTP journey initializes the connection, lists the tools, searches for `CSCE1100`, requests one section of CSCE 1100, and looks up Ada Fixture. Check the course path, eight grades, two total sections, next offset of one, and both instructor course paths. The saved responses show what the client received.

## Gotchas

Send both `application/json` and `text/event-stream` in the Accept header. A successful HTTP status alone cannot establish that a tool call succeeded. Inspect the JSON-RPC result and structured content.
