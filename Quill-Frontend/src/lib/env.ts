export type QuillDataSource = "mock" | "api";

export interface QuillApiConfig {
  apiUrl: string | null;
  v1BaseUrl: string | null;
  isConfigured: boolean;
}

export interface FrontendEnv {
  dataSource: QuillDataSource;
  apiUrl: string | null;
  v1BaseUrl: string | null;
  isApiConfigured: boolean;
  siteUrl: string;
}

const DEFAULT_SITE_URL = "https://quill.example.com";

/**
 * Validates and normalizes `NEXT_PUBLIC_QUILL_DATA_SOURCE`.
 * Defaults to `"mock"` when unset/blank, and rejects unknown values loudly.
 */
export function parseQuillDataSource(
  rawValue: string | undefined
): QuillDataSource {
  const trimmed = rawValue?.trim().toLowerCase();
  if (!trimmed) {
    return "mock";
  }
  if (trimmed === "mock" || trimmed === "api") {
    return trimmed;
  }
  throw new Error(
    `Invalid NEXT_PUBLIC_QUILL_DATA_SOURCE "${rawValue?.trim()}": expected "mock" or "api".`
  );
}

export function getQuillDataSource(): QuillDataSource {
  return parseQuillDataSource(process.env.NEXT_PUBLIC_QUILL_DATA_SOURCE);
}

/**
 * Validates and normalizes `NEXT_PUBLIC_QUILL_API_URL`.
 * Returns `null` when unset/blank (safe during pre-integration mock mode),
 * and throws a descriptive configuration error if set to a malformed value.
 */
export function parseQuillApiUrl(rawValue: string | undefined): string | null {
  const trimmed = rawValue?.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      `Invalid NEXT_PUBLIC_QUILL_API_URL "${trimmed}": expected a valid http:// or https:// base URL (e.g. http://localhost:4000).`
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Invalid NEXT_PUBLIC_QUILL_API_URL "${trimmed}": protocol must be http:// or https://.`
    );
  }

  if (parsed.username || parsed.password) {
    throw new Error(
      "Invalid NEXT_PUBLIC_QUILL_API_URL: credentials must not be embedded in public frontend URLs."
    );
  }

  if (parsed.search || parsed.hash) {
    throw new Error(
      "Invalid NEXT_PUBLIC_QUILL_API_URL: URL must not include query strings or hash fragments."
    );
  }

  const normalized = parsed.toString().replace(/\/+$/, "");

  if (/\/api(?:\/v1)?$/i.test(normalized)) {
    throw new Error(
      `Invalid NEXT_PUBLIC_QUILL_API_URL "${trimmed}": provide the backend root URL without an "/api" or "/api/v1" suffix (e.g. ${parsed.origin}).`
    );
  }

  return normalized;
}

export function resolveQuillApiConfig(
  rawValue: string | undefined
): QuillApiConfig {
  const apiUrl = parseQuillApiUrl(rawValue);
  return {
    apiUrl,
    v1BaseUrl: apiUrl ? `${apiUrl}/api/v1` : null,
    isConfigured: apiUrl !== null,
  };
}

export function parseSiteUrl(
  rawValue: string | undefined,
  fallback: string = DEFAULT_SITE_URL
): string {
  const trimmed = rawValue?.trim();
  if (!trimmed) {
    return fallback;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      `Invalid NEXT_PUBLIC_SITE_URL "${trimmed}": expected a valid http:// or https:// URL.`
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Invalid NEXT_PUBLIC_SITE_URL "${trimmed}": protocol must be http:// or https://.`
    );
  }

  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error(
      "Invalid NEXT_PUBLIC_SITE_URL: URL must not contain credentials, query strings, or hash fragments."
    );
  }

  return parsed.toString().replace(/\/+$/, "");
}

/**
 * Returns validated frontend environment configuration.
 * Accesses `process.env.NEXT_PUBLIC_*` statically so Next.js inlines client-safe values.
 */
export function getFrontendEnv(): FrontendEnv {
  const dataSource = parseQuillDataSource(
    process.env.NEXT_PUBLIC_QUILL_DATA_SOURCE
  );
  const apiConfig = resolveQuillApiConfig(process.env.NEXT_PUBLIC_QUILL_API_URL);
  const siteUrl = parseSiteUrl(process.env.NEXT_PUBLIC_SITE_URL);

  return {
    dataSource,
    apiUrl: apiConfig.apiUrl,
    v1BaseUrl: apiConfig.v1BaseUrl,
    isApiConfigured: apiConfig.isConfigured,
    siteUrl,
  };
}

/**
 * Returns the validated backend base URL or `null` when `NEXT_PUBLIC_QUILL_API_URL` is unset.
 */
export function getOptionalQuillApiUrl(): string | null {
  return resolveQuillApiConfig(process.env.NEXT_PUBLIC_QUILL_API_URL).apiUrl;
}

/**
 * Requires `NEXT_PUBLIC_QUILL_API_URL` to be configured and valid, throwing a descriptive error if missing.
 */
export function requireQuillApiUrl(
  rawValue: string | undefined = process.env.NEXT_PUBLIC_QUILL_API_URL
): string {
  const apiUrl = parseQuillApiUrl(rawValue);
  if (!apiUrl) {
    throw new Error(
      "NEXT_PUBLIC_QUILL_API_URL is not configured. Copy .env.example to .env.local and set NEXT_PUBLIC_QUILL_API_URL (e.g. http://localhost:4000)."
    );
  }
  return apiUrl;
}
