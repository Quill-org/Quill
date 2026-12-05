import { and, eq, ne } from "drizzle-orm";
import { getDb } from "@/server/db";
import { session } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requireAuthenticatedSession } from "@/server/lib/auth-guards";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import {
  applyPendingAuthCookies,
  createSupabaseAnonClient,
  createSupabaseRequestClient,
  getSupabaseAdminClient,
} from "@/server/lib/supabase/clients";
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

    const verifyClient = createSupabaseAnonClient();
    const { error: verifyError } = await verifyClient.auth.signInWithPassword({
      email: authSession.user.email,
      password: parsed.data.currentPassword,
    });

    if (verifyError) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Unable to update password. Verify your current password."
      );
    }

    const adminClient = getSupabaseAdminClient();
    const { error: updateError } = await adminClient.auth.admin.updateUserById(
      authSession.user.supabaseUserId,
      { password: parsed.data.newPassword }
    );

    if (updateError) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        updateError.message || "Unable to update password."
      );
    }

    const response = apiSuccess({
      passwordUpdated: true,
      revokedOtherSessions: parsed.data.revokeOtherSessions,
    });

    if (parsed.data.revokeOtherSessions) {
      await getDb()
        .delete(session)
        .where(
          and(
            eq(session.userId, authSession.user.id),
            ne(session.id, authSession.sessionId)
          )
        );

      const { supabase, getPendingCookies, getPendingHeaders } =
        createSupabaseRequestClient(request);
      await supabase.auth.signOut({ scope: "others" }).catch(() => {});
      applyPendingAuthCookies(response, getPendingCookies(), getPendingHeaders());
    }

    return response;
  } catch (err) {
    return apiError(err);
  }
}
