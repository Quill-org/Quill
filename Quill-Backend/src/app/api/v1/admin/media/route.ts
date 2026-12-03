import { desc, eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import crypto from "node:crypto";
import { getDb } from "@/db";
import { mediaAssets } from "@/db/schema";
import { apiError, apiSuccess } from "@/lib/api-response";
import { logAuditEvent } from "@/lib/audit";
import { requireStaffApiSession } from "@/lib/auth-guards";
import {
  deleteMediaFromBlob,
  uploadMediaToBlob,
} from "@/lib/external/blob";
import { ContentServiceError } from "@/types/service";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB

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
    const formData = await request.formData();
    const file = formData.get("file");
    const altText = String(formData.get("altText") || "").trim();

    if (!(file instanceof File)) {
      throw new ContentServiceError("VALIDATION_ERROR", "No file provided.");
    }
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Only JPEG, PNG, WebP, and AVIF images are supported."
      );
    }
    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Image must be between 1 byte and 4 MB."
      );
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-").toLowerCase();
    const pathname = `editorial/${Date.now()}-${safeName}`;
    const blob = await uploadMediaToBlob({ pathname, file });

    const id = `med_${crypto.randomUUID()}`;
    try {
      await getDb().insert(mediaAssets).values({
        id,
        url: blob.url,
        pathname: blob.pathname,
        filename: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        altText: altText || null,
        uploadedByUserId: staff.user.id,
      });
    } catch (dbErr) {
      await deleteMediaFromBlob(blob.url).catch(() => {});
      throw dbErr;
    }

    await logAuditEvent({
      actorUserId: staff.user.id,
      action: "media.upload",
      entityType: "media",
      entityId: id,
      details: { pathname: blob.pathname, sizeBytes: file.size },
    });

    metric("admin.media_upload", 1, { outcome: "success" });

    return apiSuccess(
      {
        id,
        url: blob.url,
        pathname: blob.pathname,
        filename: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        altText: altText || null,
      },
      201
    );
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

    await deleteMediaFromBlob(rows[0].url);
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
