import { mcpBodyError } from "@unt-grades/api";
import { readBoundedText, RequestBodyError, requestBodyErrorResponse } from "@/lib/request-body";
import { handler } from "./tools";

export const runtime = "nodejs";
export const maxDuration = 60;
export { handler as GET };

export async function POST(request: Request) {
  let body: string;
  try {
    body = await readBoundedText(request, 32 * 1024);
  } catch (error) {
    return requestBodyErrorResponse(error);
  }

  const error = mcpBodyError(body);
  if (error) return requestBodyErrorResponse(new RequestBodyError(error, 400));

  // Hosted runtimes can reject copies of consumed requests. Rebuild from fields.
  const headers = new Headers(request.headers);
  headers.delete("Content-Length");
  return handler(new Request(request.url, {
    method: request.method,
    headers,
    body,
    signal: request.signal,
  }));
}
