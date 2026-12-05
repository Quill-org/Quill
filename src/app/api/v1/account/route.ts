import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { account, session, user } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requireAuthenticatedSession } from "@/server/lib/auth-guards";
import { findForbiddenUserMutationFields } from "@/server/lib/auth-security";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import { getPermissionsForRole, isValidUserRole } from "@/server/lib/roles";
import { accountProfileUpdateSchema } from "@/server/lib/validation/schemas";
import { ContentServiceError } from "@/server/types/service";

export async function GET(request: Request) {
  try {
    const authSession = await requireAuthenticatedSession(request, {
      authoritative: true,
    });
    const db = getDb();

    const [userRows, accountRows, sessionRows] = await Promise.all([
      db
        .select({
          id: user.id,
          name: user.name,
          email: user.email,
          emailVerified: user.emailVerified,
          image: user.image,
          role: user.role,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        })
        .from(user)
        .where(eq(user.id, authSession.user.id))
        .limit(1),
      db
        .select({
          id: account.id,
          providerId: account.providerId,
          createdAt: account.createdAt,
        })
        .from(account)
        .where(eq(account.userId, authSession.user.id)),
      db
        .select({
          id: session.id,
          ipAddress: session.ipAddress,
          userAgent: session.userAgent,
          createdAt: session.createdAt,
          expiresAt: session.expiresAt,
        })
        .from(session)
        .where(eq(session.id, authSession.sessionId))
        .limit(1),
    ]);

    if (userRows.length === 0) {
      throw new ContentServiceError("NOT_FOUND", "Account record not found.");
    }

    const profile = userRows[0];
    if (!isValidUserRole(profile.role)) {
      throw new ContentServiceError("FORBIDDEN", "Invalid account role.");
    }

    return apiSuccess({
      user: {
        id: profile.id,
        name: profile.name,
        email: profile.email,
        emailVerified: profile.emailVerified,
        image: profile.image,
        role: profile.role,
        permissions: getPermissionsForRole(profile.role),
        createdAt: profile.createdAt.toISOString(),
        updatedAt: profile.updatedAt.toISOString(),
      },
      providers: accountRows.map((row) => ({
        id: row.id,
        providerId: row.providerId,
        hasPassword: row.providerId === "credential",
        linkedAt: row.createdAt.toISOString(),
      })),
      currentSession: sessionRows[0]
        ? {
            id: sessionRows[0].id,
            ipAddress: sessionRows[0].ipAddress,
            userAgent: sessionRows[0].userAgent,
            createdAt: sessionRows[0].createdAt.toISOString(),
            expiresAt: sessionRows[0].expiresAt.toISOString(),
          }
        : null,
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const authSession = await requireAuthenticatedSession(request, {
      requireVerifiedEmail: true,
      authoritative: true,
    });

    const ip = getClientIp(request);
    const rl = await checkRateLimit(
      `account-update:${authSession.user.id}:${ip}`,
      20,
      300
    );
    if (!rl.allowed) {
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many profile updates. Please wait briefly and try again."
      );
    }

    const body = await parseJsonBody(request, 2048);
    const forbidden = findForbiddenUserMutationFields(body, [
      "email",
      "createdAt",
      "updatedAt",
    ]);
    if (forbidden.length > 0) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        `Fields (${forbidden.join(", ")}) cannot be modified through profile updates.`
      );
    }

    const parsed = accountProfileUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid profile update payload."
      );
    }

    const updates: { name?: string; image?: string | null } = {};
    if (parsed.data.name !== undefined) {
      updates.name = parsed.data.name;
    }
    if (parsed.data.image !== undefined) {
      updates.image = parsed.data.image || null;
    }

    const db = getDb();
    const updatedRows = await db
      .update(user)
      .set(updates)
      .where(eq(user.id, authSession.user.id))
      .returning({
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        image: user.image,
        role: user.role,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      });

    if (updatedRows.length === 0) {
      throw new ContentServiceError("NOT_FOUND", "Account record not found.");
    }

    const updated = updatedRows[0];
    return apiSuccess({
      id: updated.id,
      name: updated.name,
      email: updated.email,
      emailVerified: updated.emailVerified,
      image: updated.image,
      role: authSession.user.role,
      permissions: authSession.user.permissions,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    });
  } catch (err) {
    return apiError(err);
  }
}
