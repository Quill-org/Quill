import { del, put } from "@vercel/blob";
import { ContentServiceError } from "../../types/service.ts";

export const DEFAULT_BLOB_TIMEOUT_MS = 15_000;

export function isBlobStorageConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  const token = env.BLOB_READ_WRITE_TOKEN?.trim() ?? "";
  return token.length > 0 && !/[\r\n\0]/.test(token);
}

export function redactBlobErrorString(message: string): string {
  return message
    .replace(/vercel_blob_rw_[A-Za-z0-9_-]+/gi, "[REDACTED_BLOB_TOKEN]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]");
}

async function withTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(
            new ContentServiceError(
              "SERVICE_UNAVAILABLE",
              `${label} timed out while contacting media storage.`
            )
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}

export interface BlobAdapterPorts {
  env?: Record<string, string | undefined>;
  putImpl?: typeof put;
  delImpl?: typeof del;
}

export async function uploadMediaToBlob(
  params: {
    pathname: string;
    file: File;
    timeoutMs?: number;
  },
  ports: BlobAdapterPorts = {}
): Promise<{ url: string; pathname: string }> {
  if (!isBlobStorageConfigured(ports.env)) {
    throw new ContentServiceError(
      "SERVICE_UNAVAILABLE",
      "Media storage is not configured on the server."
    );
  }

  const putFn = ports.putImpl ?? put;
  const timeoutMs = params.timeoutMs ?? DEFAULT_BLOB_TIMEOUT_MS;

  try {
    const blob = await withTimeout(
      putFn(params.pathname, params.file, {
        access: "public",
        addRandomSuffix: true,
        contentType: params.file.type,
      }),
      timeoutMs,
      "Media upload"
    );

    return {
      url: blob.url,
      pathname: blob.pathname,
    };
  } catch (err) {
    if (err instanceof ContentServiceError) {
      throw err;
    }
    const safeReason =
      err instanceof Error
        ? redactBlobErrorString(err.message)
        : "Unknown media storage failure";
    console.error("[Blob Storage] Upload failed:", safeReason);
    throw new ContentServiceError(
      "SERVICE_UNAVAILABLE",
      "Media storage is currently unavailable. Please try again shortly."
    );
  }
}

export async function deleteMediaFromBlob(
  url: string,
  ports: BlobAdapterPorts = {},
  timeoutMs = DEFAULT_BLOB_TIMEOUT_MS
): Promise<void> {
  if (!isBlobStorageConfigured(ports.env)) {
    throw new ContentServiceError(
      "SERVICE_UNAVAILABLE",
      "Media storage is not configured on the server."
    );
  }

  const delFn = ports.delImpl ?? del;

  try {
    await withTimeout(delFn(url), timeoutMs, "Media deletion");
  } catch (err) {
    if (err instanceof ContentServiceError) {
      throw err;
    }
    const safeReason =
      err instanceof Error
        ? redactBlobErrorString(err.message)
        : "Unknown media deletion failure";
    console.error("[Blob Storage] Delete failed:", safeReason);
    throw new ContentServiceError(
      "SERVICE_UNAVAILABLE",
      "Unable to remove media file from storage right now."
    );
  }
}
