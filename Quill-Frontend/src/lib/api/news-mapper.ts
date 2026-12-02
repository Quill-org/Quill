import type { Article } from "../../types/content.ts";
import {
  mapBackendArticleToFrontend,
  validateBackendPaginatedArticles,
  type BackendArticle,
  type BackendPaginatedArticlesResponse,
  type BackendPaginationMeta,
} from "./homepage-mapper.ts";

export type { BackendPaginationMeta };

export type BackendNewsPaginatedResponse = BackendPaginatedArticlesResponse;

export interface MappedNewsCollection {
  items: Article[];
  pagination: BackendPaginationMeta;
}

export function validateBackendNewsPayload(
  raw: unknown,
  requestUrl = "/api/v1/news"
): BackendNewsPaginatedResponse {
  return validateBackendPaginatedArticles(raw, "news", requestUrl);
}

/**
 * Validates and maps `GET /api/v1/news` response payloads into frontend `Article[]`,
 * strictly retaining only `news` items so ordinary articles or guides never leak into News.
 */
export function mapBackendNewsResponseToFrontend(
  rawPayload: unknown,
  requestUrl = "/api/v1/news"
): MappedNewsCollection {
  const valid = validateBackendNewsPayload(rawPayload, requestUrl);

  const items = valid.items
    .filter((entry: BackendArticle) => entry.contentType === "news")
    .map(mapBackendArticleToFrontend);

  return {
    items,
    pagination: valid.pagination,
  };
}

/**
 * Produces a visitor-safe error message for News page API failures without
 * exposing internal stack traces, URLs, credentials, or raw server details.
 */
export function toSafeNewsErrorMessage(error: {
  code?: string;
  message?: string;
}): string {
  switch (error.code) {
    case "CONFIGURATION_ERROR":
      return "The editorial API connection is not configured correctly yet. Please check the application configuration.";
    case "TIMEOUT_ERROR":
      return "The news service took too long to respond. Please try again in a moment.";
    case "NETWORK_ERROR":
      return "Unable to reach the news service right now. Please check your connection and try again.";
    case "RATE_LIMITED":
      return "Too many requests were sent in a short period. Please pause briefly and try again.";
    case "INVALID_RESPONSE":
      return "The news service returned an unexpected response format.";
    default:
      return "News dispatches could not be loaded from the editorial service right now.";
  }
}
