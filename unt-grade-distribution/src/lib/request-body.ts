import { NO_STORE_HEADERS } from "./no-store";

export class RequestBodyError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function readBoundedText(request: Request | Response, maxBytes: number, deadline = AbortSignal.timeout(5_000)) {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    void request.body?.cancel().catch(() => undefined);
    throw new RequestBodyError("Request body is too large", 413);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RequestBodyError("Invalid JSON body", 400);
  const cancelRead = () => { void reader.cancel().catch(() => undefined); };
  if (deadline.aborted) {
    cancelRead();
    throw new RequestBodyError("Request body timed out", 408);
  }
  deadline.addEventListener("abort", cancelRead, { once: true });
  try {
    const buffer = new Uint8Array(maxBytes);
    let bytes = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (deadline.aborted) throw new RequestBodyError("Request body timed out", 408);
      if (done) break;
      if (value.byteLength > maxBytes - bytes) throw new RequestBodyError("Request body is too large", 413);
      buffer.set(value, bytes);
      bytes += value.byteLength;
    }
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, bytes)); }
    catch { throw new RequestBodyError("Invalid JSON body", 400); }
  } finally {
    deadline.removeEventListener("abort", cancelRead);
    if (!deadline.aborted) cancelRead();
  }
}

export function requestBodyErrorResponse(error: unknown) {
  const status = error instanceof RequestBodyError ? error.status : 400;
  const message = error instanceof RequestBodyError ? error.message : "Invalid request body";
  return Response.json({ error: message }, { status, headers: NO_STORE_HEADERS });
}
