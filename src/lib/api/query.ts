import { getOptionalQuillApiUrl, parseQuillApiUrl } from "../env.ts";
import { ApiError } from "./errors.ts";

export type QueryParamPrimitive = string | number | boolean;
export type QueryParamValue =
  | QueryParamPrimitive
  | null
  | undefined
  | readonly QueryParamPrimitive[];

export type QueryParams = Record<string, QueryParamValue>;

export interface BuildApiUrlOptions {
  baseUrl?: string;
  versionPrefix?: string;
}

const DEFAULT_VERSION_PREFIX = "/api/v1";

function appendQueryValue(
  searchParams: URLSearchParams,
  key: string,
  value: QueryParamPrimitive
): void {
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new ApiError({
      code: "VALIDATION_ERROR",
      message: `Query parameter "${key}" must be a finite number.`,
      status: null,
      url: key,
    });
  }
  searchParams.append(key, String(value));
}

/**
 * Encodes an object of query parameters into a URL query string without a leading "?".
 * Skips `undefined` and `null` values cleanly.
 */
export function serializeQueryParams(params?: QueryParams): string {
  if (!params) return "";

  const searchParams = new URLSearchParams();
  for (const [key, rawValue] of Object.entries(params)) {
    if (rawValue === undefined || rawValue === null) {
      continue;
    }
    if (Array.isArray(rawValue)) {
      for (const item of rawValue) {
        if (item !== undefined && item !== null) {
          appendQueryValue(searchParams, key, item);
        }
      }
      continue;
    }
    appendQueryValue(searchParams, key, rawValue as QueryParamPrimitive);
  }

  return searchParams.toString();
}

function resolveConfiguredBaseUrl(explicitBaseUrl?: string): string {
  try {
    const resolved =
      explicitBaseUrl !== undefined
        ? parseQuillApiUrl(explicitBaseUrl)
        : getOptionalQuillApiUrl();

    if (!resolved) {
      if (
        explicitBaseUrl === undefined &&
        typeof window !== "undefined" &&
        window.location?.origin
      ) {
        return window.location.origin;
      }
      throw new ApiError({
        code: "CONFIGURATION_ERROR",
        message:
          "NEXT_PUBLIC_QUILL_API_URL is not configured. Set it in .env.local (e.g. http://localhost:3000) before making API requests.",
        status: null,
        url: "",
      });
    }
    return resolved;
  } catch (err) {
    if (err instanceof ApiError) {
      throw err;
    }
    throw new ApiError({
      code: "CONFIGURATION_ERROR",
      message:
        err instanceof Error
          ? err.message
          : "Invalid NEXT_PUBLIC_QUILL_API_URL configuration.",
      status: null,
      url: "",
      cause: err,
    });
  }
}

function normalizeVersionPrefix(rawPrefix: string | undefined): string {
  if (rawPrefix === undefined) return DEFAULT_VERSION_PREFIX;
  const trimmed = rawPrefix.trim();
  if (!trimmed || trimmed === "/") return "";
  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withLeadingSlash.replace(/\/+$/, "");
}

function resolveNormalizedPath(
  rawPath: string,
  versionPrefix: string
): { pathname: string; existingSearch: string } {
  const trimmed = rawPath.trim();
  if (!trimmed) {
    return {
      pathname: versionPrefix || "/",
      existingSearch: "",
    };
  }

  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed) || trimmed.startsWith("//")) {
    throw new ApiError({
      code: "VALIDATION_ERROR",
      message:
        "API request paths must be relative to the configured backend base URL.",
      status: null,
      url: trimmed,
    });
  }

  const questionIndex = trimmed.indexOf("?");
  const rawPathname =
    questionIndex >= 0 ? trimmed.slice(0, questionIndex) : trimmed;
  const existingSearch =
    questionIndex >= 0 ? trimmed.slice(questionIndex + 1) : "";

  const normalizedPathname = rawPathname.startsWith("/")
    ? rawPathname
    : `/${rawPathname}`;

  // Avoid duplicating /api/v1 and keep non-v1 /api/* routes (e.g. /api/auth/*) intact.
  const hasApiPrefix =
    normalizedPathname === "/api" || normalizedPathname.startsWith("/api/");
  const pathname =
    hasApiPrefix || !versionPrefix
      ? normalizedPathname
      : `${versionPrefix}${normalizedPathname === "/" ? "" : normalizedPathname}`;

  return { pathname, existingSearch };
}

/**
 * Builds an absolute Quill backend URL using NEXT_PUBLIC_QUILL_API_URL (or an explicit baseUrl),
 * ensuring `/api/v1` is not duplicated and query parameters are encoded cleanly.
 */
export function buildApiUrl(
  path: string,
  params?: QueryParams,
  options?: BuildApiUrlOptions
): string {
  const baseUrl = resolveConfiguredBaseUrl(options?.baseUrl);
  const versionPrefix = normalizeVersionPrefix(options?.versionPrefix);
  const { pathname, existingSearch } = resolveNormalizedPath(
    path,
    versionPrefix
  );

  const mergedParams = new URLSearchParams(existingSearch);
  if (params) {
    const encoded = serializeQueryParams(params);
    if (encoded) {
      const extraParams = new URLSearchParams(encoded);
      extraParams.forEach((value, key) => {
        mergedParams.append(key, value);
      });
    }
  }

  const queryString = mergedParams.toString();
  return `${baseUrl}${pathname}${queryString ? `?${queryString}` : ""}`;
}
