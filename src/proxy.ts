import { NextRequest, NextResponse } from "next/server";
import { applyCorsHeaders } from "@/server/lib/cors";
import {
  applyPendingAuthCookies,
  createSupabaseRequestClient,
  isSupabaseAuthConfigured,
} from "@/server/lib/supabase/clients";

export async function proxy(request: NextRequest) {
  const origin = request.headers.get("origin");
  const isApiRoute = request.nextUrl.pathname.startsWith("/api/");

  if (isApiRoute && request.method === "OPTIONS") {
    const headers = applyCorsHeaders(new Headers(), origin);
    return new NextResponse(null, { status: 204, headers });
  }

  const response = NextResponse.next();

  if (isApiRoute) {
    applyCorsHeaders(response.headers, origin);
    return response;
  }

  const cookieHeader = request.headers.get("cookie") ?? "";
  if (isSupabaseAuthConfigured() && cookieHeader.includes("sb-")) {
    try {
      const { supabase, getPendingCookies, getPendingHeaders } =
        createSupabaseRequestClient(request);
      await supabase.auth.getUser();
      applyPendingAuthCookies(
        response,
        getPendingCookies(),
        getPendingHeaders()
      );
    } catch {
      // Never block page navigation on transient session refresh errors
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/api/:path*",
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
