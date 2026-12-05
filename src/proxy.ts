import { NextRequest, NextResponse } from "next/server";
import { applyCorsHeaders } from "@/server/lib/cors";

export function proxy(request: NextRequest) {
  const origin = request.headers.get("origin");

  if (request.method === "OPTIONS") {
    const headers = applyCorsHeaders(new Headers(), origin);
    return new NextResponse(null, { status: 204, headers });
  }

  const response = NextResponse.next();
  applyCorsHeaders(response.headers, origin);
  return response;
}

export const config = {
  matcher: ["/api/:path*"],
};
