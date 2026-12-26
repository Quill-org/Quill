import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { user } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requireAuthenticatedSession } from "@/server/lib/auth-guards";
import {
  deleteOwnedMediaUrlIfApplicable,
  uploadValidatedImageAsset,
} from "@/server/lib/media-upload";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseMultipartFormData } from "@/server/lib/request";
import { getPermissionsForRole } from "@/server/lib/roles";
import { ContentServiceError } from "@/server/types/service";

export async function POST(request: Request) {
  try {
    const authSession = await requireAuthenticatedSession(request, {
      requireVerifiedEmail: true,
      authoritative: true,
    });

    const ip = getClientIp(request);
    const rl = await checkRateLimit(
      `account-avatar:${authSession.user.id}:${ip}`,
      15,
      300
    );
    if (!rl.allowed) {
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many photo updates. Please wait briefly and try again."
      );
    }

    const formData = await parseMultipartFormData(request);
    const uploaded = await uploadValidatedImageAsset({
      file: formData.get("file"),
      folder: `avatars/${authSession.user.id}`,
      uploadedByUserId: authSession.user.id,
      auditAction: "account.avatar_upload",
    });

    const db = getDb();
    const previousRows = await db
      .select({ image: user.image })
      .from(user)
      .where(eq(user.id, authSession.user.id))
      .limit(1);

    const updatedRows = await db
      .update(user)
      .set({ image: uploaded.url })
      .where(eq(user.id, authSession.user.id))
      .returning({
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        image: user.image,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      });

    if (updatedRows.length === 0) {
      await deleteOwnedMediaUrlIfApplicable(uploaded.url);
      throw new ContentServiceError("NOT_FOUND", "Account record not found.");
    }

    const prevImage = previousRows[0]?.image;
    if (prevImage && prevImage !== uploaded.url) {
      await deleteOwnedMediaUrlIfApplicable(prevImage);
    }

    const updated = updatedRows[0];
    return apiSuccess(
      {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        emailVerified: updated.emailVerified,
        image: updated.image,
        role: authSession.user.role,
        permissions: getPermissionsForRole(authSession.user.role),
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
      201
    );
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

    const db = getDb();
    const previousRows = await db
      .select({ image: user.image })
      .from(user)
      .where(eq(user.id, authSession.user.id))
      .limit(1);

    const updatedRows = await db
      .update(user)
      .set({ image: null })
      .where(eq(user.id, authSession.user.id))
      .returning({
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        image: user.image,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      });

    if (updatedRows.length === 0) {
      throw new ContentServiceError("NOT_FOUND", "Account record not found.");
    }

    await deleteOwnedMediaUrlIfApplicable(previousRows[0]?.image);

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
