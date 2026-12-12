import { searchEvent } from "@unt-grades/api";
import type { NextRequest } from "next/server";
import { isSiteOrigin } from "@/lib/cors";
import { readBoundedText, requestBodyErrorResponse, RequestBodyError } from "@/lib/request-body";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin !== null && !isSiteOrigin(origin, request.nextUrl.origin)) {
    return Response.json({ error: "Origin mismatch" }, { status: 403 });
  }

  let text: string;
  try {
    text = await readBoundedText(request, 4 * 1024);
  } catch (error) {
    return requestBodyErrorResponse(error);
  }
  const event = searchEvent(text);
  if (event.kind === "Invalid") {
    return requestBodyErrorResponse(new RequestBodyError(event.message, 400));
  }

  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return new Response(null, { status: 204 });

  const response = await fetch(`${url.replace(/\/$/, "")}/rest/v1/search_events`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      apikey: key,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: event.body,
    cache: "no-store",
    signal: AbortSignal.timeout(3_000),
  }).catch(() => null);
  void response?.body?.cancel().catch(() => undefined);
  if (!response?.ok) {
    const { search_kind: searchKind, source } = JSON.parse(event.body);
    console.error("Search log insert failed", { status: response?.status ?? 504, searchKind, source });
    return Response.json({ error: "Failed to record search" }, { status: 500 });
  }
  return Response.json({ ok: true });
}
