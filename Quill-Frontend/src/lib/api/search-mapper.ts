import type { SearchResults } from "../../types/service.ts";
import { ApiError } from "./errors.ts";
import {
  assertValidArticleRecord,
  assertValidOpportunityRecord,
  mapBackendArticleToFrontend,
  mapBackendOpportunityToFrontend,
  type BackendArticle,
  type BackendOpportunity,
} from "./homepage-mapper.ts";

export interface BackendSearchPayload {
  query: string;
  articles: BackendArticle[];
  opportunities: BackendOpportunity[];
  totalCount: number;
  limit?: number;
  hasMore?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function validateBackendSearchPayload(
  raw: unknown,
  requestUrl = "/api/v1/search"
): BackendSearchPayload {
  if (!isRecord(raw)) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected search response format received from backend.",
      status: null,
      url: requestUrl,
    });
  }

  if (typeof raw.query !== "string") {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected search response: query field is missing.",
      status: null,
      url: requestUrl,
    });
  }

  if (!Array.isArray(raw.articles) || !Array.isArray(raw.opportunities)) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message:
        "Unexpected search response: articles and opportunities must be arrays.",
      status: null,
      url: requestUrl,
    });
  }

  if (
    typeof raw.totalCount !== "number" ||
    !Number.isInteger(raw.totalCount) ||
    raw.totalCount < 0
  ) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected search response: totalCount is invalid.",
      status: null,
      url: requestUrl,
    });
  }

  const articles = raw.articles.map((item, idx) =>
    assertValidArticleRecord(
      item,
      `search response articles[${idx}]`,
      requestUrl
    )
  );
  const opportunities = raw.opportunities.map((item, idx) =>
    assertValidOpportunityRecord(
      item,
      `search response opportunities[${idx}]`,
      requestUrl
    )
  );

  return {
    query: raw.query,
    articles,
    opportunities,
    totalCount: raw.totalCount,
    ...(typeof raw.limit === "number" ? { limit: raw.limit } : {}),
    ...(typeof raw.hasMore === "boolean" ? { hasMore: raw.hasMore } : {}),
  };
}

export function mapBackendSearchResponseToFrontend(
  rawPayload: unknown,
  options?: { articleLimit?: number; opportunityLimit?: number },
  requestUrl = "/api/v1/search"
): SearchResults {
  const valid = validateBackendSearchPayload(rawPayload, requestUrl);

  const mappedArticles = valid.articles.map(mapBackendArticleToFrontend);
  const mappedOpportunities = valid.opportunities.map(
    mapBackendOpportunityToFrontend
  );

  const articles =
    typeof options?.articleLimit === "number" && options.articleLimit >= 0
      ? mappedArticles.slice(0, options.articleLimit)
      : mappedArticles;
  const opportunities =
    typeof options?.opportunityLimit === "number" &&
    options.opportunityLimit >= 0
      ? mappedOpportunities.slice(0, options.opportunityLimit)
      : mappedOpportunities;

  return {
    articles,
    opportunities,
    totalArticles: mappedArticles.length,
    totalOpportunities: mappedOpportunities.length,
    totalCount: valid.totalCount,
    hasMore: valid.hasMore,
  };
}

export function toSafeSearchErrorMessage(error: {
  code?: string;
  message?: string;
}): string {
  switch (error.code) {
    case "CONFIGURATION_ERROR":
      return "Search is not configured correctly yet. Please verify the application configuration.";
    case "TIMEOUT_ERROR":
      return "Search took too long to respond. Please try again in a moment.";
    case "NETWORK_ERROR":
      return "Unable to reach the search service right now. Please check your connection.";
    case "RATE_LIMITED":
      return "Too many search requests were sent recently. Please pause briefly and try again.";
    case "INVALID_RESPONSE":
      return "Search returned an unexpected response format.";
    default:
      return "Search is temporarily unavailable. Please try again shortly.";
  }
}
