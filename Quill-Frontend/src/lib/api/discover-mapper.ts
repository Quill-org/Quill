import type { DiscoverData } from "../../types/service.ts";
import { ApiError } from "./errors.ts";
import {
  mapBackendArticleToFrontend,
  mapBackendOpportunityToFrontend,
  validateBackendPaginatedArticles,
  validateBackendPaginatedOpportunities,
  type BackendArticle,
  type BackendOpportunity,
  type BackendPaginatedArticlesResponse,
  type BackendPaginatedOpportunitiesResponse,
} from "./homepage-mapper.ts";

const SUPPORTED_DISCOVER_ARTICLE_TYPES = new Set([
  "article",
  "news",
  "guide",
  "discover",
]);

export interface BackendDiscoverPayloads {
  articlesResponse: BackendPaginatedArticlesResponse;
  opportunitiesResponse: BackendPaginatedOpportunitiesResponse;
}

export function validateBackendDiscoverPayloads(
  rawArticlesPayload: unknown,
  rawOpportunitiesPayload: unknown
): BackendDiscoverPayloads {
  return {
    articlesResponse: validateBackendPaginatedArticles(
      rawArticlesPayload,
      "discover editorial archive",
      "/api/v1/articles"
    ),
    opportunitiesResponse: validateBackendPaginatedOpportunities(
      rawOpportunitiesPayload,
      "discover opportunities index",
      "/api/v1/opportunities"
    ),
  };
}

function assertKnownArticleTypes(items: BackendArticle[]): BackendArticle[] {
  for (let idx = 0; idx < items.length; idx++) {
    const contentType = items[idx].contentType;
    if (
      contentType !== undefined &&
      !SUPPORTED_DISCOVER_ARTICLE_TYPES.has(contentType)
    ) {
      throw new ApiError({
        code: "INVALID_RESPONSE",
        message: `Unexpected contentType "${String(contentType)}" received in discover editorial archive (items[${idx}]).`,
        status: null,
        url: "/api/v1/articles",
      });
    }
  }
  return items;
}

/**
 * Validates and maps backend editorial archive (`/api/v1/articles`) and
 * open opportunities (`/api/v1/opportunities?availability=open`) payloads
 * into the frontend `DiscoverData` model.
 */
export function mapBackendDiscoverToFrontend(
  rawArticlesPayload: unknown,
  rawOpportunitiesPayload: unknown
): DiscoverData {
  const valid = validateBackendDiscoverPayloads(
    rawArticlesPayload,
    rawOpportunitiesPayload
  );

  const validArticleRecords = assertKnownArticleTypes(
    valid.articlesResponse.items
  );
  const articles = validArticleRecords.map(mapBackendArticleToFrontend);

  const opportunities = valid.opportunitiesResponse.items
    .map((entry: BackendOpportunity) => mapBackendOpportunityToFrontend(entry))
    .filter((opp) => opp.status !== "closed");

  return {
    articles,
    opportunities,
  };
}

/**
 * Produces a visitor-safe error message for Discover page API failures without
 * exposing internal stack traces, URLs, credentials, or raw server details.
 */
export function toSafeDiscoverErrorMessage(error: {
  code?: string;
  message?: string;
}): string {
  switch (error.code) {
    case "CONFIGURATION_ERROR":
      return "The editorial API connection is not configured correctly yet. Please check the application configuration.";
    case "TIMEOUT_ERROR":
      return "The editorial archive took too long to respond. Please try again in a moment.";
    case "NETWORK_ERROR":
      return "Unable to reach the editorial archive right now. Please check your connection and try again.";
    case "RATE_LIMITED":
      return "Too many requests were sent in a short period. Please pause briefly and try again.";
    case "INVALID_RESPONSE":
      return "The editorial archive returned an unexpected response format.";
    default:
      return "Discover content could not be loaded from the editorial service right now.";
  }
}
