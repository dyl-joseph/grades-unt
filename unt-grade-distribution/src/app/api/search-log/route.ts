import { NextRequest, NextResponse } from "next/server";
import { isSiteOrigin } from "@/lib/cors";
import { buildSearchLogRow, type SearchLogPayload, type SearchLogRow } from "@/lib/search-log";

import { readBoundedJson, requestBodyErrorResponse } from "@/lib/request-body";

const SUPABASE_REST_SUFFIX = "/rest/v1/search_events";

function getSupabaseConfig() {
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return null;
  }

  return { supabaseUrl, serviceRoleKey };
}

async function insertSearchEvent(row: SearchLogRow, config: NonNullable<ReturnType<typeof getSupabaseConfig>>) {
  try {
    const response = await fetch(`${config.supabaseUrl.replace(/\/$/, "")}${SUPABASE_REST_SUFFIX}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.serviceRoleKey}`,
        apikey: config.serviceRoleKey,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(row),
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });

    if (!response.ok) {
      return { ok: false as const, status: response.status };
    }

    return { ok: true as const };
  } catch {
    // Network failures and timeouts must not surface as unhandled route errors.
    return { ok: false as const, status: 504 };
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin !== null && !isSiteOrigin(origin, request.nextUrl.origin)) {
    return NextResponse.json({ error: "Origin mismatch" }, { status: 403 });
  }

  let payload: SearchLogPayload;

  try {
    payload = (await readBoundedJson(request, 4 * 1024)) as SearchLogPayload;
  } catch (error) {
    return requestBodyErrorResponse(error);
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return NextResponse.json({ error: "JSON body must be an object" }, { status: 400 });
  }
  const row = buildSearchLogRow(payload);
  if (!row) {
    return NextResponse.json({ error: "rawQuery is required for course searches" }, { status: 400 });
  }

  const config = getSupabaseConfig();
  // Logging is optional (local dev, previews): accept and drop instead of erroring on every search.
  if (!config) return new NextResponse(null, { status: 204 });

  const result = await insertSearchEvent(row, config);
  if (!result.ok) {
    console.error("Search log insert failed", { status: result.status, searchKind: row.search_kind, source: row.source });
    return NextResponse.json({ error: "Failed to record search" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
