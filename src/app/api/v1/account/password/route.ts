import { APIError } from "better-auth/api";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { getAuth } from "@/server/lib/auth";
import { requireAuthenticatedSession } from "@/server/lib/auth-guards";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import { accountPasswordChangeSchema } from "@/server/lib/validation/schemas";
import { ContentServiceError } from "@/server/types/service";

export async function POST(request: Request) {
  try {
    const authSession = await requireAuthenticatedSession(request, {
      requireVerifiedEmail: true,
      authoritative: true,
    });

    const ip = getClientIp(request);
    const rl = await checkRateLimit(
      `account-password:${authSession.user.id}:${ip}`,
      10,
      300
    );
    if (!rl.allowed) {
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many password change attempts. Please wait before trying again."
      );
    }

    const body = await parseJsonBody(request, 2048);
    const parsed = accountPasswordChangeSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid password change request."
      );
    }

    let authResponse: Response;
    try {
      authResponse = await getAuth().api.changePassword({
        headers: request.headers,
        body: {
          currentPassword: parsed.data.currentPassword,
          newPassword: parsed.data.newPassword,
          revokeOtherSessions: parsed.data.revokeOtherSessions,
        },
        asResponse: true,
      });
    } catch (err) {
      if (err instanceof APIError) {
        throw new ContentServiceError(
          "VALIDATION_ERROR",
          err.body?.message || "Unable to update password."
        );
      }
      throw err;
    }

    if (!authResponse.ok) {
      const errorPayload = (await authResponse.json().catch(() => null)) as {
        message?: string;
      } | null;
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        errorPayload?.message ||
          "Unable to update password. Verify your current password."
      );
    }

    const response = apiSuccess({
      passwordUpdated: true,
      revokedOtherSessions: parsed.data.revokeOtherSessions,
    });

    for (const cookieHeader of authResponse.headers.getSetCookie()) {
      response.headers.append("Set-Cookie", cookieHeader);
    }

    return response;
  } catch (err) {
    return apiError(err);
  }
}
