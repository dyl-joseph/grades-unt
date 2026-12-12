import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { NextRequest } from "next/server";
import { POST } from "./route";

function configureDatabase(t: TestContext, enabled = true) {
  const settings = { SUPABASE_URL: "https://database.example.test/", SUPABASE_SERVICE_ROLE_KEY: "fixture-key" };
  for (const [name, value] of Object.entries(settings)) {
    const previous = process.env[name];
    if (enabled) process.env[name] = value;
    else delete process.env[name];
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
}

test("search logging rejects foreign browser origins before reading or writing an event", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected external write"); });
  const response = await POST(new NextRequest("https://untgrades.app/api/search-log", {
    method: "POST", headers: { origin: "https://unrelated.example" }, body: "{}",
  }));
  assert.equal(response.status, 403);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("search logging rejects oversized and non-object bodies before external writes", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected external write"); });
  configureDatabase(t);
  for (const [body, expected, error] of [
    ["{", 400, "Invalid JSON body"],
    ['{"rawQuery":"\\ud83d"}', 400, "Invalid JSON body"],
    ['{"resultCountCourses":1e400}', 400, "Invalid JSON body"],
    ["null", 400, "JSON body must be an object"],
    ["[]", 400, "JSON body must be an object"],
    ["42", 400, "JSON body must be an object"],
    [JSON.stringify({ searchKind: "course", rawQuery: "   " }), 400, "rawQuery is required for course searches"],
    [JSON.stringify({ rawQuery: "x".repeat(4096) }), 413, "Request body is too large"],
  ] as const) {
    const response = await POST(new NextRequest("https://example.test/api/search-log", { method: "POST", body }));
    assert.equal(response.status, expected);
    assert.deepEqual(await response.json(), { error });
  }
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("search logging is a no-op when Supabase is not configured", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected external write"); });
  configureDatabase(t, false);
  const response = await POST(new NextRequest("https://example.test/api/search-log", {
    method: "POST",
    body: JSON.stringify({ rawQuery: "ACCT 2010", searchKind: "course" }),
  }));
  assert.equal(response.status, 204);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("an expired upload cannot log a partial event even if it already contains valid JSON", async (t) => {
  configureDatabase(t);
  const fetchMock = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 201 }));
  for (const prefix of ["", '{"searchKind":"instructor"}']) {
    const deadline = new AbortController();
    const clock = t.mock.method(AbortSignal, "timeout", () => deadline.signal);
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        if (prefix) controller.enqueue(new TextEncoder().encode(prefix));
      },
      cancel() { cancelled = true; },
    });
    const pending = POST(new NextRequest("https://example.test/api/search-log", { method: "POST", body }));
    await Promise.resolve();
    deadline.abort();
    const response = await pending;
    clock.mock.restore();
    assert.equal(response.status, 408);
    assert.equal(cancelled, true);
  }
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("search logging reports upstream network failures instead of throwing", async (t) => {
  t.mock.method(globalThis, "fetch", async () => { throw new TypeError("fetch failed"); });
  const log = t.mock.method(console, "error", () => undefined);
  configureDatabase(t);
  const response = await POST(new NextRequest("https://example.test/api/search-log", {
    method: "POST",
    body: JSON.stringify({ rawQuery: "ACCT 2010", searchKind: "course", source: "untrusted input" }),
  }));
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "Failed to record search" });
  assert.deepEqual(log.mock.calls[0].arguments, ["Search log insert failed", { status: 504, searchKind: "course", source: "site" }]);
});

test("a rejected search insert discards the response stream and logs only sanitized metadata", async (t) => {
  configureDatabase(t);
  let cancelled = false;
  const body = new ReadableStream({ cancel() { cancelled = true; } });
  const log = t.mock.method(console, "error", () => undefined);
  t.mock.method(globalThis, "fetch", async () => new Response(body, { status: 503 }));
  const response = await POST(new NextRequest("https://example.test/api/search-log", {
    method: "POST", body: JSON.stringify({ searchKind: "instructor", rawQuery: "Ada Fixture", source: "compare" }),
  }));
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "Failed to record search" });
  assert.deepEqual(log.mock.calls[0].arguments, ["Search log insert failed", { status: 503, searchKind: "instructor", source: "compare" }]);
  assert.equal(cancelled, true);
});

test("the Supabase request contains only allowed fields and drops every non-course query", async (t) => {
  configureDatabase(t);
  const rows: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://database.example.test/rest/v1/search_events");
    assert.equal(init.method, "POST");
    assert.equal(init.cache, "no-store");
    const headers = new Headers(init.headers);
    assert.equal(headers.get("authorization"), "Bearer fixture-key");
    assert.equal(headers.get("apikey"), "fixture-key");
    assert.equal(headers.get("prefer"), "return=minimal");
    rows.push(JSON.parse(String(init.body)));
    return new Response(null, { status: 201 });
  });
  for (const searchKind of ["course", "instructor", "mixed", "invalid"]) {
    const response = await POST(new NextRequest("https://untgrades.app/api/search-log", {
      method: "POST", headers: { origin: "https://www.untgrades.app" },
      body: JSON.stringify({
        searchKind, source: "compare", rawQuery: searchKind === "course" ? "  CSCE   1100 " : "Ada Fixture",
        coursePrefix: " CSCE ",
        courseNumber: "1100", courseTitle: " Algorithms ", normalizedQuery: "  ",
        instructorFirstName: "Ada", instructorLastName: "Fixture",
        resultCountCourses: 3.7, resultCountInstructors: -5,
      }),
    }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
  }
  const counts = { source: "compare", result_count_courses: 3, result_count_instructors: 0 };
  assert.deepEqual(rows, [
    {
      ...counts, search_kind: "course", raw_query: "CSCE   1100", normalized_query: "csce 1100",
      course_prefix: "CSCE", course_number: "1100", course_title: "Algorithms",
    },
    ...["instructor", "mixed", "unknown"].map((search_kind) => ({
      ...counts, search_kind, raw_query: null, normalized_query: null,
      course_prefix: null, course_number: null, course_title: null,
    })),
  ]);
});
