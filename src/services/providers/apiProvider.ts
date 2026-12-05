import {
  ApiError,
  createApiClient,
  isApiError,
  mapBackendArticleDetailPayload,
  mapBackendCategoriesToFrontend,
  mapBackendContactResponse,
  mapBackendDiscoverToFrontend,
  mapBackendGuidesResponseToFrontend,
  mapBackendHomepageToFrontend,
  mapBackendNewsResponseToFrontend,
  mapBackendNewsletterResponse,
  mapBackendOpportunitiesResponseToFrontend,
  mapBackendOpportunityDetailPayload,
  mapBackendSearchResponseToFrontend,
  mapBackendTagsToFrontend,
  mapBackendTaxonomyToFrontend,
  validateContactInput,
  validateNewsletterInput,
  type ApiClientConfig,
} from "../../lib/api/index.ts";
import { parseQuillApiUrl } from "../../lib/env.ts";
import type { Article, Category, Opportunity, Tag } from "../../types/content.ts";
import type {
  ArticleDetailData,
  ArticleQueryParams,
  ContactSubmissionInput,
  ContactSubmissionResult,
  DiscoverData,
  HomepageData,
  NewsQueryParams,
  NewsletterSubscriptionInput,
  NewsletterSubscriptionResult,
  OpportunityQueryParams,
  SearchQuery,
  SearchResults,
  TaxonomyData,
  TaxonomyQueryParams,
  TaxonomySectionScope,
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

    async getDiscoverData(): Promise<DiscoverData> {
      assertBackendUrlConfigured(config.baseUrl);
      const [articlesPayload, opportunitiesPayload] = await Promise.all([
        client.get<unknown>("/articles", {
          params: { pageSize: 50 },
          cache: "no-store",
        }),
        client.get<unknown>("/opportunities", {
          params: { availability: "open", pageSize: 50 },
          cache: "no-store",
        }),
      ]);

      return mapBackendDiscoverToFrontend(
        articlesPayload,
        opportunitiesPayload
      );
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

    async getGuides(limit?: number): Promise<Article[]> {
      assertBackendUrlConfigured(config.baseUrl);
      const pageSize =
        typeof limit === "number" && Number.isFinite(limit)
          ? Math.min(50, Math.max(1, Math.floor(limit)))
          : 50;

      const payload = await client.get<unknown>("/guides", {
        params: { pageSize },
        cache: "no-store",
      });
      return mapBackendGuidesResponseToFrontend(payload, "/api/v1/guides").items;
    },

    async getOpportunities(
      params?: OpportunityQueryParams
    ): Promise<Opportunity[]> {
      assertBackendUrlConfigured(config.baseUrl);
      const pageSize =
        typeof params?.limit === "number" && Number.isFinite(params.limit)
          ? Math.min(50, Math.max(1, Math.floor(params.limit)))
          : 50;
      const page =
        typeof params?.page === "number" && Number.isFinite(params.page)
          ? Math.max(1, Math.floor(params.page))
          : undefined;

      let availability: "open" | "closing_soon" | "expired" | "all" | undefined;
      if (params?.status === "closing-soon") {
        availability = "closing_soon";
      } else if (params?.status === "closed") {
        availability = "expired";
      } else if (params?.status === "open") {
        availability = "open";
      } else if (params?.includeClosed === false) {
        availability = "open";
      } else if (params?.includeClosed === true) {
        availability = "all";
      }

      const typeParam = params?.type
        ? (params.type.toLowerCase() as
            | "scholarship"
            | "fellowship"
            | "grant"
            | "internship")
        : undefined;

      const payload = await client.get<unknown>("/opportunities", {
        params: {
          type: typeParam,
          availability,
          region: params?.region,
          sort: params?.sort,
          page,
          pageSize,
        },
        cache: "no-store",
      });

      return mapBackendOpportunitiesResponseToFrontend(
        payload,
        "/api/v1/opportunities"
      ).items;
    },

    async getOpportunityBySlug(slug: string): Promise<Opportunity | null> {
      assertBackendUrlConfigured(config.baseUrl);
      const trimmedSlug = slug.trim();
      if (!trimmedSlug) return null;

      const endpoint = `/opportunities/${encodeURIComponent(trimmedSlug)}`;
      try {
        const payload = await client.get<unknown>(endpoint, {
          cache: "no-store",
        });
        return mapBackendOpportunityDetailPayload(
          payload,
          `/api/v1${endpoint}`
        );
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

    async search(params: SearchQuery): Promise<SearchResults> {
      assertBackendUrlConfigured(config.baseUrl);
      const trimmedQuery = params.query.trim();
      if (trimmedQuery.length < 2) {
        return {
          articles: [],
          opportunities: [],
          totalArticles: 0,
          totalOpportunities: 0,
          totalCount: 0,
          hasMore: false,
        };
      }

      const rawLimit =
        params.limit ??
        Math.max(params.articleLimit ?? 5, params.opportunityLimit ?? 4);
      const limit =
        typeof rawLimit === "number" && Number.isFinite(rawLimit)
          ? Math.min(24, Math.max(1, Math.floor(rawLimit)))
          : 12;

      const payload = await client.get<unknown>("/search", {
        params: {
          q: trimmedQuery.slice(0, 160),
          type: params.type,
          category: params.category,
          region: params.region,
          availability: params.availability,
          limit,
        },
        signal: params.signal,
        cache: "no-store",
      });

      return mapBackendSearchResponseToFrontend(
        payload,
        {
          articleLimit: params.articleLimit,
          opportunityLimit: params.opportunityLimit,
        },
        "/api/v1/search"
      );
    },

    async getCategories(
      sectionScope?: TaxonomySectionScope
    ): Promise<Category[]> {
      assertBackendUrlConfigured(config.baseUrl);
      const payload = await client.get<unknown>("/taxonomy", {
        params: {
          kind: "categories",
          sectionScope,
        },
        cache: "no-store",
      });
      return mapBackendCategoriesToFrontend(
        payload,
        "/api/v1/taxonomy?kind=categories"
      );
    },

    async getTags(): Promise<Tag[]> {
      assertBackendUrlConfigured(config.baseUrl);
      const payload = await client.get<unknown>("/taxonomy", {
        params: { kind: "tags" },
        cache: "no-store",
      });
      return mapBackendTagsToFrontend(payload, "/api/v1/taxonomy?kind=tags");
    },

    async getTaxonomy(
      params?: Omit<TaxonomyQueryParams, "kind">
    ): Promise<TaxonomyData> {
      assertBackendUrlConfigured(config.baseUrl);
      const limit =
        typeof params?.limit === "number" && Number.isFinite(params.limit)
          ? Math.min(100, Math.max(1, Math.floor(params.limit)))
          : undefined;

      const payload = await client.get<unknown>("/taxonomy", {
        params: {
          kind: "all",
          sectionScope: params?.sectionScope,
          limit,
        },
        cache: "no-store",
      });
      return mapBackendTaxonomyToFrontend(payload, "/api/v1/taxonomy");
    },

    async submitContactMessage(
      payload: ContactSubmissionInput
    ): Promise<ContactSubmissionResult> {
      assertBackendUrlConfigured(config.baseUrl);
      const check = validateContactInput(payload);
      if (!check.valid || !check.data) {
        throw new ApiError({
          code: "VALIDATION_ERROR",
          message: check.message || "Please check all contact form fields.",
          status: 400,
          details: { fieldErrors: check.fieldErrors },
          url: "/api/v1/contact",
        });
      }

      const response = await client.post<unknown>("/contact", check.data, {
        cache: "no-store",
      });
      return mapBackendContactResponse(response, "/api/v1/contact");
    },

    async subscribeNewsletter(
      payload: NewsletterSubscriptionInput
    ): Promise<NewsletterSubscriptionResult> {
      assertBackendUrlConfigured(config.baseUrl);
      const check = validateNewsletterInput(payload);
      if (!check.valid || !check.data) {
        throw new ApiError({
          code: "VALIDATION_ERROR",
          message: check.message || "Enter a valid email address.",
          status: 400,
          details: { fieldErrors: check.fieldErrors },
          url: "/api/v1/newsletter/subscribe",
        });
      }

      const response = await client.post<unknown>(
        "/newsletter/subscribe",
        check.data,
        { cache: "no-store" }
      );
      return mapBackendNewsletterResponse(
        response,
        "/api/v1/newsletter/subscribe"
      );
    },
  };
}

export const apiContentProvider = createApiContentProvider();
