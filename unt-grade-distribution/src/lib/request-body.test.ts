import assert from "node:assert/strict";
import test from "node:test";
import { readBoundedText, RequestBodyError } from "./request-body";

function request(body: string, headers?: Record<string, string>) {
  return new Request("https://example.test/api/mcp", { method: "POST", body, headers });
}

test("bounded text accepts a body at the exact byte limit", async () => {
  assert.equal(await readBoundedText(request('{"x":1}'), 7), '{"x":1}');
});

test("bounded text checks actual UTF-8 bytes even with a false Content-Length", async () => {
  await assert.rejects(readBoundedText(request('"éé"', { "content-length": "1" }), 5),
    (error: unknown) => error instanceof RequestBodyError && error.status === 413);
});

test("bounded text rejects oversized declared length without reading bytes", async () => {
  await assert.rejects(readBoundedText(request("{}", { "content-length": "100" }), 10),
    (error: unknown) => error instanceof RequestBodyError && error.status === 413);
});

test("bounded text rejects malformed UTF-8", async () => {
  const invalid = new Response(new Uint8Array([0xc0, 0x80]));
  await assert.rejects(readBoundedText(invalid, 2),
    (error: unknown) => error instanceof RequestBodyError && error.status === 400);
});

test("a deadline that elapsed before headers arrived cancels the response before the first read", async () => {
  let cancelled = false;
  const response = new Response(new ReadableStream({
    pull() { assert.fail("expired response was read"); },
    cancel() { cancelled = true; },
  }, { highWaterMark: 0 }));
  await assert.rejects(readBoundedText(response, 100, AbortSignal.abort()),
    (error: unknown) => error instanceof RequestBodyError && error.status === 408);
  assert.equal(cancelled, true);
});

test("bounded text cancels a stalled stream at the deadline", async (t) => {
  const deadline = new AbortController();
  t.mock.method(AbortSignal, "timeout", (ms: number) => {
    assert.equal(ms, 5_000);
    return deadline.signal;
  });
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new TextEncoder().encode("{}")); },
    cancel() {
      cancelled = true;
      return new Promise<void>(() => {});
    },
  });
  const streamed = new Request("https://example.test/api/mcp", Object.assign(
    { method: "POST", body }, { duplex: "half" },
  ));
  const pending = readBoundedText(streamed, 100);
  await Promise.resolve();
  deadline.abort();
  await assert.rejects(pending, (error: unknown) => error instanceof RequestBodyError && error.status === 408);
  assert.equal(cancelled, true);
});
