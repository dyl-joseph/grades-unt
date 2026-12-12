import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { POST } from "./route";

async function call(method: string, id: number, params: object) {
  const response = await POST(new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-11-25",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  }));
  assert.equal(response.status, 200);
  const body = await response.text();
  const data = body.split("\n").find((line) => line.startsWith("data: "));
  assert.ok(data);
  return JSON.parse(data.slice(6));
}

test("MCP endpoint initializes and exposes read-only grade tools", async () => {
  const initialized = await call("initialize", 1, {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "test", version: "1.0" },
  });
  assert.equal(initialized.result.serverInfo.name, "unt-grades");

  const listed = await call("tools/list", 2, {});
  assert.deepEqual(listed.result.tools.map((tool: { name: string }) => tool.name), [
    "search_grades",
    "get_course_grades",
    "get_instructor_courses",
  ]);
  assert.ok(listed.result.tools.every((tool: { annotations: { readOnlyHint?: boolean } }) =>
    tool.annotations.readOnlyHint === true
  ));
});

test("public/llms.txt documents the tools, inputs and pagination the endpoint serves", async () => {
  type ListedTool = { name: string; inputSchema: { properties: Record<string, { default?: number; maximum?: number }>; required?: string[] } };
  const { result } = await call("tools/list", 3, {});
  const tools: ListedTool[] = result.tools;
  const llms = await readFile(new URL("../../../../public/llms.txt", import.meta.url), "utf8");
  const documented = Array.from(llms.matchAll(/^- `(\w+)`: [^\n]*?Inputs?: ([^\n]*)$/gm), ([, name, inputs]) => {
    const [required, optional = ""] = inputs.split("; optional ");
    const names = (text: string) => Array.from(text.matchAll(/`(\w+)`/g), ([, input]) => input).sort();
    return { name, required: names(required), optional: names(optional) };
  });
  assert.deepEqual(documented, tools.map((tool) => {
    const required = [...(tool.inputSchema.required ?? [])].sort();
    const optional = Object.keys(tool.inputSchema.properties).filter((input) => !required.includes(input)).sort();
    return { name: tool.name, required, optional };
  }));
  const { offset, limit } = tools.find((tool) => tool.name === "get_course_grades")!.inputSchema.properties;
  assert.match(llms, new RegExp(`offset \`${offset.default}\` and limit \`${limit.default}\`. The maximum limit is \`${limit.maximum}\``));
});

test("MCP rejects batch amplification before executing any grade tools", async () => {
  const message = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_grades", arguments: { query: "CSCE" } } };
  const response = await POST(new Request("http://localhost/api/mcp", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify([message, message]),
  }));
  assert.equal(response.status, 400);
  assert.match(await response.text(), /batch requests are not supported/);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
});

test("MCP bounds actual request body bytes before tool work", async () => {
  const response = await POST(new Request("http://localhost/api/mcp", {
    method: "POST", body: JSON.stringify({ padding: "x".repeat(32 * 1024) }),
  }));
  assert.equal(response.status, 413);
});

test("MCP rejects malformed or unsupported JSON without caching the error", async () => {
  for (const body of [
    "", "{", "undefined", '{"id":"\\ud83d"}', '{"id":1e400}',
    '{"nested":' + "[".repeat(10_000) + "]".repeat(10_000) + "}",
  ]) {
    const malformed = await POST(new Request("http://localhost/api/mcp", { method: "POST", body }));
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), { error: "Invalid JSON body" });
    assert.match(malformed.headers.get("cache-control") ?? "", /no-store/);
  }
});

test("MCP rebuilds consumed streaming requests from fields and removes stale Content-Length", async (t) => {
  const { NextRequest } = await import("next/server");
  const NativeRequest = globalThis.Request;
  const url = "https://www.untgrades.app/api/mcp";
  const payload = JSON.stringify({
    jsonrpc: "2.0", id: 99, method: "initialize",
    params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "streamed café", version: "1.0" } },
  }, null, 2);
  const bytes = new TextEncoder().encode(payload);
  const controller = new AbortController();
  const incoming = new NextRequest(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json", Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-11-25", "Content-Length": String(bytes.length),
      "X-Request-Test": "preserved",
    },
    body: new ReadableStream({ start(stream) { stream.enqueue(bytes); stream.close(); } }),
    signal: controller.signal,
  });
  const rebuilt: Request[] = [];
  class HostedRequest extends NativeRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      if (input instanceof NativeRequest && input.bodyUsed) throw new TypeError("Cannot copy a consumed request");
      super(input, init);
      if (input === url) rebuilt.push(this);
    }
  }
  globalThis.Request = HostedRequest;
  t.after(() => { globalThis.Request = NativeRequest; });
  const response = await POST(incoming);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /"name":"unt-grades"/);
  assert.equal(incoming.bodyUsed, true);
  assert.equal(rebuilt.length, 1);
  assert.equal(rebuilt[0].url, url);
  assert.equal(rebuilt[0].method, "POST");
  assert.equal(rebuilt[0].headers.has("content-length"), false);
  assert.equal(rebuilt[0].headers.get("mcp-protocol-version"), "2025-11-25");
  assert.equal(rebuilt[0].headers.get("x-request-test"), "preserved");
  controller.abort();
  assert.equal(rebuilt[0].signal.aborted, true);
});

test("MCP does not disguise internal request-construction failures as invalid client JSON", async (t) => {
  const NativeRequest = globalThis.Request;
  const incoming = new NativeRequest("https://www.untgrades.app/api/mcp", { method: "POST", body: "{}" });
  const failure = new Error("Synthetic request-construction failure");
  class BrokenRequest extends NativeRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) { super(input, init); throw failure; }
  }
  globalThis.Request = BrokenRequest;
  t.after(() => { globalThis.Request = NativeRequest; });
  await assert.rejects(POST(incoming), (error: unknown) => error === failure);
});

test("MCP returns both result formats, reports missing courses and rejects invalid pages", async () => {
  const search = await call("tools/call", 7, { name: "search_grades", arguments: { query: "  CSCE1030  " } });
  assert.equal(search.id, 7);
  assert.equal(search.result.structuredContent.courses[0].path, "/course/CSCE/1030");
  assert.deepEqual(JSON.parse(search.result.content[0].text), search.result.structuredContent);

  const missing = await call("tools/call", 8, { name: "get_course_grades", arguments: { prefix: "NOSUCH", number: "0000" } });
  assert.deepEqual(missing.result, { isError: true, content: [{ type: "text", text: "Course not found" }] });
  for (const paging of [{ offset: -1 }, { limit: 0 }, { limit: 51 }, { offset: 1.5 }]) {
    const invalid = await call("tools/call", 9, {
      name: "get_instructor_courses", arguments: { firstName: "Ada", lastName: "Fixture", ...paging },
    });
    assert.equal(invalid.result.isError, true);
    assert.match(invalid.result.content[0].text, /Input validation error/);
  }
});
