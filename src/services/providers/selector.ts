import { ApiError } from "../../lib/api/errors.ts";
import {
  parseQuillApiUrl,
  parseQuillDataSource,
  type QuillDataSource,
} from "../../lib/env.ts";
import type { ContentProvider } from "./types.ts";

export interface ProviderSelectionOptions {
  dataSource?: string;
  apiUrl?: string;
  mockProvider: ContentProvider;
  apiProvider: ContentProvider;
}

/**
 * Resolves the configured data source (`mock` by default when unset)
 * and enforces valid backend configuration before selecting `"api"`.
 */
export function resolveConfiguredDataSource(
  rawDataSource: string | undefined = process.env.NEXT_PUBLIC_QUILL_DATA_SOURCE,
  rawApiUrl: string | undefined = process.env.NEXT_PUBLIC_QUILL_API_URL
): QuillDataSource {
  const hasExplicitOverrides = arguments.length > 0;
  let dataSource: QuillDataSource;
  try {
    if (
      !hasExplicitOverrides &&
      !rawDataSource?.trim() &&
      (Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()) ||
        Boolean(process.env.DATABASE_URL?.trim()))
    ) {
      dataSource = "api";
    } else {
      dataSource = parseQuillDataSource(rawDataSource);
    }
  } catch (err) {
    throw new ApiError({
      code: "CONFIGURATION_ERROR",
      message:
        err instanceof Error
          ? err.message
          : "Invalid NEXT_PUBLIC_QUILL_DATA_SOURCE configuration.",
      status: null,
      url: "",
      cause: err,
    });
  }

  if (dataSource === "api") {
    try {
      const apiUrl = parseQuillApiUrl(rawApiUrl);
      const hasSameOriginBrowserFallback =
        rawApiUrl === undefined &&
        typeof window !== "undefined" &&
        Boolean(window.location?.origin);
      if (!apiUrl && !hasSameOriginBrowserFallback) {
        throw new ApiError({
          code: "CONFIGURATION_ERROR",
          message:
            "NEXT_PUBLIC_QUILL_DATA_SOURCE is set to \"api\", but NEXT_PUBLIC_QUILL_API_URL is missing. Configure NEXT_PUBLIC_QUILL_API_URL in .env.local or switch back to NEXT_PUBLIC_QUILL_DATA_SOURCE=mock.",
          status: null,
          url: "",
        });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }
      throw new ApiError({
        code: "CONFIGURATION_ERROR",
        message:
          err instanceof Error
            ? err.message
            : "Invalid NEXT_PUBLIC_QUILL_API_URL configuration for API mode.",
        status: null,
        url: "",
        cause: err,
      });
    }
  }

  return dataSource;
}

export function selectContentProvider(
  options: ProviderSelectionOptions
): ContentProvider {
  const dataSource = resolveConfiguredDataSource(
    options.dataSource,
    options.apiUrl
  );
  return dataSource === "api" ? options.apiProvider : options.mockProvider;
}
