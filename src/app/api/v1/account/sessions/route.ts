import { and, desc, eq, gt, ne } from "drizzle-orm";
import { getDb } from "@/server/db";
import { session } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requireAuthenticatedSession } from "@/server/lib/auth-guards";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import {
  clearQuillSessionCookies,
} from "@/server/lib/supabase/auth-bridge";
import {
  applyPendingAuthCookies,
  createSupabaseRequestClient,
  getSupabaseAdminClient,
  isSupabaseAuthConfigured,
} from "@/server/lib/supabase/clients";
import { ContentServiceError } from "@/server/types/service";

export async function GET(request: Request) {
  try {
    const authSession = await requireAuthenticatedSession(request, {
      requireVerifiedEmail: true,
      authoritative: true,
    });

    const now = new Date();
    const rows = await getDb()
      .select({
        id: session.id,
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        expiresAt: session.expiresAt,
      })
      .from(session)
      .where(
        and(eq(session.userId, authSession.user.id), gt(session.expiresAt, now))
      )
      .orderBy(desc(session.updatedAt));

    return apiSuccess({
      sessions: rows.map((row) => ({
        id: row.id,
        isCurrent: row.id === authSession.sessionId,
        ipAddress: row.ipAddress,
        userAgent: row.userAgent,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const authSession = await requireAuthenticatedSession(request, {
      requireVerifiedEmail: true,
      authoritative: true,
    });

    const ip = getClientIp(request);
    const rl = await checkRateLimit(
      `account-sessions:${authSession.user.id}:${ip}`,
      20,
      300
    );
    if (!rl.allowed) {
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many session management requests. Please wait briefly."
      );
    }

    const { searchParams } = new URL(request.url);
    const targetId = searchParams.get("id")?.trim();
    const scope = searchParams.get("scope")?.trim();
    const db = getDb();

    if (targetId) {
      const deleted = await db
        .delete(session)
        .where(
          and(
            eq(session.id, targetId),
            eq(session.userId, authSession.user.id)
          )
        )
        .returning({ id: session.id });

      if (deleted.length === 0) {
        throw new ContentServiceError("NOT_FOUND", "Session not found.");
      }

      const revokedCurrent = targetId === authSession.sessionId;
      const response = apiSuccess({
        revokedCount: deleted.length,
        revokedCurrentSession: revokedCurrent,
      });

      if (revokedCurrent) {
        const { supabase, getPendingCookies, getPendingHeaders } =
          createSupabaseRequestClient(request);
        await supabase.auth.signOut().catch(() => {});
        applyPendingAuthCookies(
          response,
          [...getPendingCookies(), ...clearQuillSessionCookies()],
          getPendingHeaders()
        );
      }

      return response;
    }

    if (scope === "others") {
      const deleted = await db
        .delete(session)
        .where(
          and(
            eq(session.userId, authSession.user.id),
            ne(session.id, authSession.sessionId)
          )
        )
        .returning({ id: session.id });

      const { supabase, getPendingCookies, getPendingHeaders } =
        createSupabaseRequestClient(request);
      await supabase.auth.signOut({ scope: "others" }).catch(() => {});

      const response = apiSuccess({
        revokedCount: deleted.length,
        revokedCurrentSession: false,
      });
      applyPendingAuthCookies(response, getPendingCookies(), getPendingHeaders());
      return response;
    }

    if (scope === "all") {
      const deleted = await db
        .delete(session)
        .where(eq(session.userId, authSession.user.id))
        .returning({ id: session.id });

      const { supabase, getPendingCookies, getPendingHeaders } =
        createSupabaseRequestClient(request);
      await supabase.auth.signOut().catch(() => {});
      if (isSupabaseAuthConfigured()) {
        await getSupabaseAdminClient()
          .auth.admin.signOut(authSession.user.supabaseUserId, "global")
          .catch(() => {});
      }

      const response = apiSuccess({
        revokedCount: deleted.length,
        revokedCurrentSession: true,
      });
      applyPendingAuthCookies(
        response,
        [...getPendingCookies(), ...clearQuillSessionCookies()],
        getPendingHeaders()
      );
      return response;
    }

    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Specify ?id=<sessionId>, ?scope=others, or ?scope=all."
    );
  } catch (err) {
    return apiError(err);
  }
}
