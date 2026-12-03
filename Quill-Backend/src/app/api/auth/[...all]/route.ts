import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";
import { isTransactionalEmailConfigured } from "@/lib/email-dispatch";
import { EmailDeliveryError } from "@/lib/email/service";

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

  const pathname = new URL(request.url).pathname.replace(/\/+$/, "");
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
