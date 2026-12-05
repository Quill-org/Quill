import { ContentServiceError } from "../../types/service.ts";
import { getSupabaseAdminClient } from "../supabase/clients.ts";
import {
  getSupabaseStorageBucket,
  isSupabaseStorageConfigured,
} from "../supabase/config.ts";

export const DEFAULT_STORAGE_TIMEOUT_MS = 15_000;

export function isStorageConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return isSupabaseStorageConfigured(env);
}

export function getStorageBucketName(
  env: Record<string, string | undefined> = process.env
): string {
  return getSupabaseStorageBucket(env);
}

export function redactStorageErrorString(message: string): string {
  return message
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+/g, "[REDACTED_JWT]")
    .replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gi, "[REDACTED_SUPABASE_KEY]")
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
              `${label} timed out while contacting Supabase Storage.`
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

export interface StorageUploadResult {
  url: string;
  pathname: string;
}

export interface StorageBucketPort {
  upload(
    path: string,
    body: Uint8Array,
    options: { contentType: string; upsert: boolean }
  ): Promise<{ data: { path: string } | null; error: { message: string } | null }>;
  remove(paths: string[]): Promise<{ data: unknown; error: { message: string } | null }>;
  getPublicUrl(path: string): { data: { publicUrl: string } };
}

export interface StorageAdapterPorts {
  env?: Record<string, string | undefined>;
  bucket?: StorageBucketPort;
}

function resolveBucketPort(ports: StorageAdapterPorts): StorageBucketPort {
  if (ports.bucket) return ports.bucket;
  const bucketName = getStorageBucketName(ports.env);
  return getSupabaseAdminClient().storage.from(bucketName);
}

export function extractOwnedStoragePath(
  urlOrPath: string | null | undefined,
  env: Record<string, string | undefined> = process.env
): string | null {
  const raw = urlOrPath?.trim();
  if (!raw) return null;

  const bucketName = getStorageBucketName(env);
  if (!raw.startsWith("http://") && !raw.startsWith("https://")) {
    return raw.replace(/^\/+/, "");
  }

  try {
    const parsed = new URL(raw);
    const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL ?? env.SUPABASE_URL;
    if (supabaseUrl?.trim()) {
      const configuredOrigin = new URL(supabaseUrl.trim()).origin;
      if (parsed.origin !== configuredOrigin) {
        return null;
      }
    } else if (!parsed.hostname.endsWith(".supabase.co")) {
      return null;
    }

    const prefix = `/storage/v1/object/public/${bucketName}/`;
    if (!parsed.pathname.startsWith(prefix)) {
      return null;
    }
    return decodeURIComponent(parsed.pathname.slice(prefix.length));
  } catch {
    return null;
  }
}

export async function uploadMediaToStorage(
  params: {
    pathname: string;
    file: File;
    timeoutMs?: number;
  },
  ports: StorageAdapterPorts = {}
): Promise<StorageUploadResult> {
  if (!ports.bucket && !isStorageConfigured(ports.env)) {
    throw new ContentServiceError(
      "SERVICE_UNAVAILABLE",
      "Supabase media storage is not configured on the server."
    );
  }

  const bucket = resolveBucketPort(ports);
  const timeoutMs = params.timeoutMs ?? DEFAULT_STORAGE_TIMEOUT_MS;
  const objectPath = params.pathname.replace(/^\/+/, "");

  try {
    const bytes = new Uint8Array(await params.file.arrayBuffer());
    const result = await withTimeout(
      bucket.upload(objectPath, bytes, {
        contentType: params.file.type,
        upsert: false,
      }),
      timeoutMs,
      "Media upload"
    );

    if (result.error || !result.data?.path) {
      throw new Error(
        result.error?.message || "Supabase Storage did not return an object path."
      );
    }

    const { data: urlData } = bucket.getPublicUrl(result.data.path);
    return {
      url: urlData.publicUrl,
      pathname: result.data.path,
    };
  } catch (err) {
    if (err instanceof ContentServiceError) {
      throw err;
    }
    const safeReason =
      err instanceof Error
        ? redactStorageErrorString(err.message)
        : "Unknown media storage failure";
    console.error("[Supabase Storage] Upload failed:", safeReason);
    throw new ContentServiceError(
      "SERVICE_UNAVAILABLE",
      "Media storage is currently unavailable. Please try again shortly."
    );
  }
}

export async function deleteMediaFromStorage(
  urlOrPath: string,
  ports: StorageAdapterPorts = {},
  timeoutMs = DEFAULT_STORAGE_TIMEOUT_MS
): Promise<void> {
  if (!ports.bucket && !isStorageConfigured(ports.env)) {
    throw new ContentServiceError(
      "SERVICE_UNAVAILABLE",
      "Supabase media storage is not configured on the server."
    );
  }

  const objectPath = extractOwnedStoragePath(urlOrPath, ports.env ?? process.env);
  if (!objectPath) return;

  const bucket = resolveBucketPort(ports);

  try {
    const res = await withTimeout(
      bucket.remove([objectPath]),
      timeoutMs,
      "Media deletion"
    );
    if (res.error) {
      throw new Error(res.error.message);
    }
  } catch (err) {
    if (err instanceof ContentServiceError) {
      throw err;
    }
    const safeReason =
      err instanceof Error
        ? redactStorageErrorString(err.message)
        : "Unknown media deletion failure";
    console.error("[Supabase Storage] Delete failed:", safeReason);
    throw new ContentServiceError(
      "SERVICE_UNAVAILABLE",
      "Unable to remove media file from storage right now."
    );
  }
}
