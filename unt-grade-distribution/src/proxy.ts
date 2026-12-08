import { NextRequest, NextResponse } from "next/server";
import { isSiteOrigin } from "./lib/cors";
import { checkRequestLimit } from "./lib/rate-limit";

export async function proxy(request: NextRequest) {
  const { group, headers, rejection } = await checkRequestLimit(request);
  if (!group) return NextResponse.next();

  const preflight = request.method === "OPTIONS";
  const response = preflight ? new NextResponse(null, { status: 204 }) : rejection ?? NextResponse.next();
  for (const [name, value] of headers) response.headers.set(name, value);
  const isMcp = group === "mcp";
  if (preflight || isMcp || group === "log") {
    const origin = request.headers.get("origin");
    if (origin && isSiteOrigin(origin, request.nextUrl.origin)) {
      response.headers.set("Access-Control-Allow-Origin", origin);
      response.headers.set("Vary", "Origin");
    }
    response.headers.set("Access-Control-Allow-Methods", isMcp ? "GET, POST, DELETE, OPTIONS" : "GET, POST, OPTIONS");
    response.headers.set("Access-Control-Allow-Headers", isMcp ? "Content-Type, MCP-Protocol-Version, MCP-Session-Id, Last-Event-ID" : "Content-Type");
    response.headers.set("Access-Control-Expose-Headers", "Retry-After, X-RateLimit-Remaining, MCP-Session-Id");
    response.headers.set("Access-Control-Max-Age", "86400");
  }
  return response;
}

export const config = {
  matcher: ["/api/mcp", "/api/search-log", "/encrypted/:path*", "/:path(.*%.*)"],
};
