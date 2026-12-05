import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/server/lib/auth";
import { isGoogleOAuthConfigured } from "@/server/lib/auth-oauth";
import { isTransactionalEmailConfigured } from "@/server/lib/email-dispatch";
import { EmailDeliveryError } from "@/server/lib/email/service";

const EMAIL_STATUS_POST_PATHS = new Set([
  "/api/auth/sign-up/email",
  "/api/auth/send-verification-email",
  "/api/auth/request-password-reset",
]);

export async function GET(request: Request) {
  const handler = toNextJsHandler(getAuth());
  return handler.GET(request);
}

export async function POST(request: Request) {
  const pathname = new URL(request.url).pathname.replace(/\/+$/, "");

  if (pathname === "/api/auth/sign-in/social" && !isGoogleOAuthConfigured()) {
    try {
      const preview = (await request.clone().json().catch(() => ({}))) as {
        provider?: unknown;
      };
      if (!preview.provider || preview.provider === "google") {
        return Response.json(
          {
            code: "GOOGLE_OAUTH_NOT_CONFIGURED",
            message:
              "Google Sign-In is not configured on the backend yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
          },
          { status: 503 }
        );
      }
    } catch {
      // Fall through cleanly to Better Auth
    }
  }

  const handler = toNextJsHandler(getAuth());

  let response: Response;
  try {
    response = await handler.POST(request);
  } catch (err) {
    if (err instanceof EmailDeliveryError) {
      return Response.json(
        {
          code: "EMAIL_DELIVERY_FAILED",
          message:
            "Unable to deliver email right now. Please try again shortly.",
        },
        { status: err.status }
      );
    }
    throw err;
  }

  if (
    EMAIL_STATUS_POST_PATHS.has(pathname) &&
    response.ok &&
    response.headers.get("content-type")?.includes("application/json")
  ) {
    try {
      const cloned = response.clone();
      const payload = (await cloned.json()) as unknown;
      if (
        payload &&
        typeof payload === "object" &&
        !Array.isArray(payload)
      ) {
        const headers = new Headers(response.headers);
        headers.delete("content-length");
        return new Response(
          JSON.stringify({
            ...(payload as Record<string, unknown>),
            emailDeliveryConfigured: isTransactionalEmailConfigured(),
          }),
          {
            status: response.status,
            statusText: response.statusText,
            headers,
          }
        );
      }
    } catch {
      // Preserve original Better Auth response if cloning fails
    }
  }

  return response;
}
