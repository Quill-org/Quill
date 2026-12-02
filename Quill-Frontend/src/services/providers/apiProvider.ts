import {
  ApiError,
  createApiClient,
  isApiError,
  mapBackendArticleDetailPayload,
  mapBackendHomepageToFrontend,
  mapBackendNewsResponseToFrontend,
  type ApiClientConfig,
} from "../../lib/api/index.ts";
import { parseQuillApiUrl } from "../../lib/env.ts";
import type { Article, Opportunity } from "../../types/content.ts";
import type {
  ArticleDetailData,
  ArticleQueryParams,
  HomepageData,
  NewsQueryParams,
  OpportunityQueryParams,
  SearchQuery,
  SearchResults,
} from "../../types/service.ts";
import type { ContentProvider } from "./types.ts";

export type ApiProviderCapability =
  | "getArticles"
  | "getArticleBySlug"
  | "getFeaturedArticle"
  | "getRelatedArticles"
  | "getNews"
  | "getGuides"
  | "getOpportunities"
  | "getOpportunityBySlug"
  | "search";

/**
 * Explicit typed error thrown when an API-backed provider method is invoked
 * before its feature endpoint integration has been implemented.
 * Prevents silently falling back to mock data.
 */
export class PendingApiCapabilityError extends ApiError {
  readonly capability: ApiProviderCapability;
  readonly plannedEndpoint: string;

  constructor(capability: ApiProviderCapability, plannedEndpoint: string) {
    super({
      code: "CAPABILITY_PENDING",
      message: `API provider capability "${capability}" (${plannedEndpoint}) is not yet integrated. Enable NEXT_PUBLIC_QUILL_DATA_SOURCE=mock or complete the endpoint integration step.`,
      status: 501,
      url: plannedEndpoint,
    });
    this.name = "PendingApiCapabilityError";
    this.capability = capability;
    this.plannedEndpoint = plannedEndpoint;
  }
}

export function isPendingApiCapabilityError(
  value: unknown
): value is PendingApiCapabilityError {
  return value instanceof PendingApiCapabilityError;
}

export interface ApiContentProvider extends ContentProvider {
  readonly name: "api";
  readonly client: ReturnType<typeof createApiClient>;
}

function assertBackendUrlConfigured(explicitBaseUrl?: string): string {
  const raw =
    explicitBaseUrl !== undefined
      ? explicitBaseUrl
      : process.env.NEXT_PUBLIC_QUILL_API_URL;
  try {
    const resolved = parseQuillApiUrl(raw);
    if (!resolved) {
      throw new ApiError({
        code: "CONFIGURATION_ERROR",
        message:
          "NEXT_PUBLIC_QUILL_API_URL is required when NEXT_PUBLIC_QUILL_DATA_SOURCE=api.",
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

/**
 * Creates the API-backed ContentProvider wired to the centralized Step 2 API client.
 * Feature-specific endpoint methods fail explicitly with `PendingApiCapabilityError`
 * (or `ApiError("CONFIGURATION_ERROR")` if backend config is missing) until integrated.
 */
export function createApiContentProvider(
  config: ApiClientConfig = {}
): ApiContentProvider {
  const client = createApiClient(config);

  function pendingCapability(
    capability: ApiProviderCapability,
    plannedEndpoint: string
  ): never {
    assertBackendUrlConfigured(config.baseUrl);
    throw new PendingApiCapabilityError(capability, plannedEndpoint);
  }

  return {
    name: "api",
    client,

    async getHomepageData(): Promise<HomepageData> {
      assertBackendUrlConfigured(config.baseUrl);
      const payload = await client.get<unknown>("/homepage", {
        cache: "no-store",
      });
      return mapBackendHomepageToFrontend(payload, "/api/v1/homepage");
    },

    async getArticles(_params?: ArticleQueryParams): Promise<Article[]> {
      void _params;
      return pendingCapability("getArticles", "/api/v1/articles");
    },

    async getArticleBySlug(slug: string): Promise<Article | null> {
      assertBackendUrlConfigured(config.baseUrl);
      const trimmedSlug = slug.trim();
      if (!trimmedSlug) return null;

      const endpoint = `/articles/${encodeURIComponent(trimmedSlug)}`;
      try {
        const payload = await client.get<unknown>(endpoint, {
          cache: "no-store",
        });
        return mapBackendArticleDetailPayload(payload, `/api/v1${endpoint}`).article;
      } catch (err) {
        if (
          isApiError(err) &&
          (err.status === 404 ||
            err.code === "NOT_FOUND" ||
            (err.status === 400 && err.code === "VALIDATION_ERROR"))
        ) {
          return null;
        }
        throw err;
      }
    },

    async getArticleWithRelated(slug: string): Promise<ArticleDetailData | null> {
      assertBackendUrlConfigured(config.baseUrl);
      const trimmedSlug = slug.trim();
      if (!trimmedSlug) return null;

      const endpoint = `/articles/${encodeURIComponent(trimmedSlug)}`;
      try {
        const payload = await client.get<unknown>(endpoint, {
          params: { includeRelated: 1 },
          cache: "no-store",
        });
        return mapBackendArticleDetailPayload(payload, `/api/v1${endpoint}`);
      } catch (err) {
        if (
          isApiError(err) &&
          (err.status === 404 ||
            err.code === "NOT_FOUND" ||
            (err.status === 400 && err.code === "VALIDATION_ERROR"))
        ) {
          return null;
        }
        throw err;
      }
    },

    async getFeaturedArticle(): Promise<Article | null> {
      return pendingCapability("getFeaturedArticle", "/api/v1/homepage");
    },

    async getRelatedArticles(
      currentArticle: Article,
      limit = 3
    ): Promise<Article[]> {
      assertBackendUrlConfigured(config.baseUrl);
      const trimmedSlug = currentArticle.slug.trim();
      if (!trimmedSlug) return [];

      const endpoint = `/articles/${encodeURIComponent(trimmedSlug)}`;
      try {
        const payload = await client.get<unknown>(endpoint, {
          params: { includeRelated: 1 },
          cache: "no-store",
        });
        const mapped = mapBackendArticleDetailPayload(payload, `/api/v1${endpoint}`);
        return mapped.related.slice(0, Math.max(0, limit));
      } catch (err) {
        if (
          isApiError(err) &&
          (err.status === 404 ||
            err.code === "NOT_FOUND" ||
            (err.status === 400 && err.code === "VALIDATION_ERROR"))
        ) {
          return [];
        }
        throw err;
      }
    },

    async getNews(params?: NewsQueryParams): Promise<Article[]> {
      assertBackendUrlConfigured(config.baseUrl);
      const pageSize =
        typeof params?.limit === "number" && Number.isFinite(params.limit)
          ? Math.min(50, Math.max(1, Math.floor(params.limit)))
          : 50;
      const page =
        typeof params?.page === "number" && Number.isFinite(params.page)
          ? Math.max(1, Math.floor(params.page))
          : undefined;

      const payload = await client.get<unknown>("/news", {
        params: {
          region: params?.region,
          category: params?.category,
          page,
          pageSize,
        },
        cache: "no-store",
      });
      return mapBackendNewsResponseToFrontend(payload, "/api/v1/news").items;
    },

    async getGuides(_limit?: number): Promise<Article[]> {
      void _limit;
      return pendingCapability("getGuides", "/api/v1/guides");
    },

    async getOpportunities(
      _params?: OpportunityQueryParams
    ): Promise<Opportunity[]> {
      void _params;
      return pendingCapability("getOpportunities", "/api/v1/opportunities");
    },

    async getOpportunityBySlug(_slug: string): Promise<Opportunity | null> {
      void _slug;
      return pendingCapability(
        "getOpportunityBySlug",
        "/api/v1/opportunities/:slug"
      );
    },

    async search(_params: SearchQuery): Promise<SearchResults> {
      void _params;
      return pendingCapability("search", "/api/v1/search");
    },
  };
}

export const apiContentProvider = createApiContentProvider();
