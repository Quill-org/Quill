import type { Article } from "../../types/content.ts";
import { ApiError } from "./errors.ts";
import {
  assertValidArticleRecord,
  mapBackendArticleToFrontend,
  type BackendArticle,
} from "./homepage-mapper.ts";

export interface BackendPaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface BackendNewsPaginatedResponse {
  items: BackendArticle[];
  pagination: BackendPaginationMeta;
}

export interface MappedNewsCollection {
  items: Article[];
  pagination: BackendPaginationMeta;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validatePaginationMeta(
  raw: unknown,
  requestUrl: string
): BackendPaginationMeta {
  if (!isRecord(raw)) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected news response: pagination metadata is missing or invalid.",
      status: null,
      url: requestUrl,
    });
  }

  const { page, pageSize, total, totalPages } = raw;
  if (
    typeof page !== "number" ||
    !Number.isInteger(page) ||
    page < 1 ||
    typeof pageSize !== "number" ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    typeof total !== "number" ||
    !Number.isInteger(total) ||
    total < 0 ||
    typeof totalPages !== "number" ||
    !Number.isInteger(totalPages) ||
    totalPages < 0
  ) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected news response: pagination metadata contains invalid bounds.",
      status: null,
      url: requestUrl,
    });
  }

  return { page, pageSize, total, totalPages };
}

export function validateBackendNewsPayload(
  raw: unknown,
  requestUrl = "/api/v1/news"
): BackendNewsPaginatedResponse {
  if (!isRecord(raw) || !Array.isArray(raw.items)) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected news response format received from backend.",
      status: null,
      url: requestUrl,
    });
  }

  const pagination = validatePaginationMeta(raw.pagination, requestUrl);
  const items = raw.items.map((item, idx) =>
    assertValidArticleRecord(item, `items[${idx}]`, requestUrl)
  );

  return { items, pagination };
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
    .filter((entry) => entry.contentType === "news")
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
