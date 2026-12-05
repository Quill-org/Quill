import crypto from "node:crypto";
import { getDb } from "@/server/db";
import { mediaAssets } from "@/server/db/schema";
import { logAuditEvent } from "@/server/lib/audit";
import {
  deleteMediaFromBlob,
  uploadMediaToBlob,
} from "@/server/lib/external/blob";
import { ContentServiceError } from "@/server/types/service";

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

export const MAX_IMAGE_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB

export interface UploadedImageAsset {
  id: string;
  url: string;
  pathname: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  altText: string | null;
}

/**
 * Validates and uploads an image File to Vercel Blob storage and records it in `mediaAssets`.
 */
export async function uploadValidatedImageAsset(params: {
  file: unknown;
  folder: string;
  altText?: string | null;
  uploadedByUserId: string;
  auditAction?: string;
}): Promise<UploadedImageAsset> {
  const { file, folder, uploadedByUserId, auditAction } = params;
  const altText = params.altText?.trim() || null;

  if (!(file instanceof File)) {
    throw new ContentServiceError("VALIDATION_ERROR", "No image file provided.");
  }
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type)) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Only JPEG, PNG, WebP, and AVIF images are supported."
    );
  }
  if (file.size === 0 || file.size > MAX_IMAGE_UPLOAD_BYTES) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Image must be between 1 byte and 4 MB."
    );
  }

  const safeFolder = folder.replace(/^\/+|\/+$/g, "") || "uploads";
  const safeName =
    file.name.replace(/[^a-zA-Z0-9._-]/g, "-").toLowerCase() || "image";
  const pathname = `${safeFolder}/${Date.now()}-${safeName}`;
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
      altText,
      uploadedByUserId,
    });
  } catch (dbErr) {
    await deleteMediaFromBlob(blob.url).catch(() => {});
    throw dbErr;
  }

  if (auditAction) {
    await logAuditEvent({
      actorUserId: uploadedByUserId,
      action: auditAction,
      entityType: "media",
      entityId: id,
      details: { pathname: blob.pathname, sizeBytes: file.size },
    });
  }

  return {
    id,
    url: blob.url,
    pathname: blob.pathname,
    filename: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    altText,
  };
}

/**
 * Safely deletes a previously uploaded Vercel Blob URL without touching external OAuth avatars.
 */
export async function deleteOwnedBlobUrlIfApplicable(
  url: string | null | undefined
): Promise<void> {
  if (!url) return;
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol === "https:" &&
      parsed.hostname.endsWith(".blob.vercel-storage.com")
    ) {
      await deleteMediaFromBlob(url).catch(() => {});
    }
  } catch {
    // Ignore malformed or external URLs
  }
}
