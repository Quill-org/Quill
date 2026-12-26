import crypto from "node:crypto";
import { getDb } from "@/server/db";
import { mediaAssets } from "@/server/db/schema";
import { logAuditEvent } from "@/server/lib/audit";
import {
  deleteMediaFromStorage,
  uploadMediaToStorage,
} from "@/server/lib/external/storage";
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

function matchesImageMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.length < 12) return false;
  if (mimeType === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mimeType === "image/webp") {
    const riff =
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46;
    const webp =
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;
    return riff && webp;
  }
  if (mimeType === "image/avif") {
    return (
      bytes[4] === 0x66 &&
      bytes[5] === 0x74 &&
      bytes[6] === 0x79 &&
      bytes[7] === 0x70
    );
  }
  return false;
}

/**
 * Validates and uploads an image File to Supabase Storage and records it in `mediaAssets`.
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

  const headerBytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!matchesImageMagicBytes(headerBytes, file.type)) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Uploaded file contents do not match the declared image format."
    );
  }

  const safeFolder = folder.replace(/^\/+|\/+$/g, "") || "uploads";
  const safeName =
    file.name
      .replace(/[^a-zA-Z0-9._-]/g, "-")
      .replace(/\.{2,}/g, ".")
      .replace(/^[.-]+/, "")
      .toLowerCase() || "image";
  const pathname = `${safeFolder}/${Date.now()}-${safeName}`;
  const stored = await uploadMediaToStorage({ pathname, file });

  const id = `med_${crypto.randomUUID()}`;
  try {
    await getDb().insert(mediaAssets).values({
      id,
      url: stored.url,
      pathname: stored.pathname,
      filename: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      altText,
      uploadedByUserId,
    });
  } catch (dbErr) {
    await deleteMediaFromStorage(stored.url).catch(() => {});
    throw dbErr;
  }

  if (auditAction) {
    await logAuditEvent({
      actorUserId: uploadedByUserId,
      action: auditAction,
      entityType: "media",
      entityId: id,
      details: { pathname: stored.pathname, sizeBytes: file.size },
    });
  }

  return {
    id,
    url: stored.url,
    pathname: stored.pathname,
    filename: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    altText,
  };
}

/**
 * Safely deletes a previously uploaded Supabase Storage object URL without touching external OAuth avatars.
 */
export async function deleteOwnedMediaUrlIfApplicable(
  url: string | null | undefined
): Promise<void> {
  if (!url) return;
  await deleteMediaFromStorage(url).catch(() => {});
}
