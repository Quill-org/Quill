import { ContentServiceError } from "../../types/service.ts";

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
  storageBucket: string;
}

export interface SupabaseReadiness {
  urlConfigured: boolean;
  anonKeyConfigured: boolean;
  serviceRoleConfigured: boolean;
  authConfigured: boolean;
  storageConfigured: boolean;
  storageBucket: string;
  missingFields: string[];
}

export function normalizeSupabaseUrl(raw: string | undefined): string {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    return parsed.origin;
  } catch {
    return "";
  }
}

export function getSupabaseStorageBucket(
  env: Record<string, string | undefined> = process.env
): string {
  return env.SUPABASE_STORAGE_BUCKET?.trim() || "quill-media";
}

export function getSupabaseReadiness(
  env: Record<string, string | undefined> = process.env
): SupabaseReadiness {
  const url = normalizeSupabaseUrl(env.NEXT_PUBLIC_SUPABASE_URL ?? env.SUPABASE_URL);
  const anonKey =
    (env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? env.SUPABASE_ANON_KEY)?.trim() ?? "";
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  const storageBucket = getSupabaseStorageBucket(env);

  const missingFields: string[] = [];
  if (!url) missingFields.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!anonKey) missingFields.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!serviceRoleKey) missingFields.push("SUPABASE_SERVICE_ROLE_KEY");

  return {
    urlConfigured: Boolean(url),
    anonKeyConfigured: Boolean(anonKey),
    serviceRoleConfigured: Boolean(serviceRoleKey),
    authConfigured: Boolean(url && anonKey && serviceRoleKey),
    storageConfigured: Boolean(url && serviceRoleKey),
    storageBucket,
    missingFields,
  };
}

export function isSupabaseAuthConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return getSupabaseReadiness(env).authConfigured;
}

export function isSupabaseStorageConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return getSupabaseReadiness(env).storageConfigured;
}

export function resolveSupabaseConfig(
  env: Record<string, string | undefined> = process.env
): SupabaseConfig {
  const url = normalizeSupabaseUrl(env.NEXT_PUBLIC_SUPABASE_URL ?? env.SUPABASE_URL);
  const anonKey =
    (env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? env.SUPABASE_ANON_KEY)?.trim() ?? "";
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  const storageBucket = getSupabaseStorageBucket(env);

  if (!url || !anonKey) {
    throw new ContentServiceError(
      "SERVICE_UNAVAILABLE",
      "Supabase authentication is not configured on the server (set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY)."
    );
  }

  return {
    url,
    anonKey,
    serviceRoleKey,
    storageBucket,
  };
}
