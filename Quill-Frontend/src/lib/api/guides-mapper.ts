import type { Article } from "../../types/content.ts";
import {
  mapBackendArticleToFrontend,
  validateBackendPaginatedArticles,
  type BackendArticle,
  type BackendPaginatedArticlesResponse,
  type BackendPaginationMeta,
} from "./homepage-mapper.ts";

export type BackendGuidesPaginatedResponse = BackendPaginatedArticlesResponse;

export interface MappedGuidesCollection {
  items: Article[];
  pagination: BackendPaginationMeta;
}

export function validateBackendGuidesPayload(
  raw: unknown,
  requestUrl = "/api/v1/guides"
): BackendGuidesPaginatedResponse {
  return validateBackendPaginatedArticles(raw, "guides", requestUrl);
}

/**
 * Validates and maps `GET /api/v1/guides` response payloads into frontend `Article[]`,
 * strictly retaining only `guide` items so other editorial types never leak onto `/guides`.
 */
export function mapBackendGuidesResponseToFrontend(
  rawPayload: unknown,
  requestUrl = "/api/v1/guides"
): MappedGuidesCollection {
  const valid = validateBackendGuidesPayload(rawPayload, requestUrl);

  const items = valid.items
    .filter((entry: BackendArticle) => entry.contentType === "guide")
    .map(mapBackendArticleToFrontend);

  return {
    items,
    pagination: valid.pagination,
  };
}

/**
 * Produces a visitor-safe error message for Guides page API failures without
 * exposing internal stack traces, URLs, credentials, or raw server details.
 */
export function toSafeGuidesErrorMessage(error: {
  code?: string;
  message?: string;
}): string {
  switch (error.code) {
    case "CONFIGURATION_ERROR":
      return "The editorial API connection is not configured correctly yet. Please check the application configuration.";
    case "TIMEOUT_ERROR":
      return "The guides service took too long to respond. Please try again in a moment.";
    case "NETWORK_ERROR":
      return "Unable to reach the guides service right now. Please check your connection and try again.";
    case "RATE_LIMITED":
      return "Too many requests were sent in a short period. Please pause briefly and try again.";
    case "INVALID_RESPONSE":
      return "The guides service returned an unexpected response format.";
    default:
      return "Guides and explainers could not be loaded from the editorial service right now.";
  }
}
