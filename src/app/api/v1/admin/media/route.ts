import { desc, eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/server/db";
import { mediaAssets } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { logAuditEvent } from "@/server/lib/audit";
import { requireStaffApiSession } from "@/server/lib/auth-guards";
import { deleteMediaFromStorage } from "@/server/lib/external/storage";
import { uploadValidatedImageAsset } from "@/server/lib/media-upload";
import { parseMultipartFormData } from "@/server/lib/request";
import { ContentServiceError } from "@/server/types/service";

export async function GET(request: Request) {
  try {
    await requireStaffApiSession(request);
    const rows = await getDb()
      .select()
      .from(mediaAssets)
      .orderBy(desc(mediaAssets.createdAt))
      .limit(100);
    return apiSuccess(rows);
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const staff = await requireStaffApiSession(request);
    const formData = await parseMultipartFormData(request);
    const uploaded = await uploadValidatedImageAsset({
      file: formData.get("file"),
      folder: "editorial",
      altText: String(formData.get("altText") || "").trim() || null,
      uploadedByUserId: staff.user.id,
      auditAction: "media.upload",
    });

    metric("admin.media_upload", 1, { outcome: "success" });

    return apiSuccess(uploaded, 201);
  } catch (err) {
    metric("admin.media_upload", 1, { outcome: "error" });
    return apiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const staff = await requireStaffApiSession(request);
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      throw new ContentServiceError("VALIDATION_ERROR", "Media asset ID is required.");
    }

    const db = getDb();
    const rows = await db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.id, id))
      .limit(1);

    if (rows.length === 0) {
      throw new ContentServiceError("NOT_FOUND", "Media asset not found.");
    }

    await deleteMediaFromStorage(rows[0].url);
    await db.delete(mediaAssets).where(eq(mediaAssets.id, id));

    await logAuditEvent({
      actorUserId: staff.user.id,
      action: "media.delete",
      entityType: "media",
      entityId: id,
      details: { pathname: rows[0].pathname },
    });

    return apiSuccess({ deleted: true, id });
  } catch (err) {
    return apiError(err);
  }
}
