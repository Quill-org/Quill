import { isDatabaseConfigured } from "@/server/db";
import {
  composeHomepagePayload,
  serializePublicArticle,
  serializePublicOpportunity,
  serializePublicPaginated,
} from "@/server/lib/public-serializers";
import { parseSlugParam } from "@/server/lib/validation/public-api";
import {
  getAllArticles as getBackendArticles,
  getArticleBySlug as getBackendArticleBySlug,
  getArticlesByPlacement as getBackendArticlesByPlacement,
  getFeaturedArticle as getBackendFeaturedArticle,
  getRelatedArticles as getBackendRelatedArticles,
} from "@/server/services/articles.service";
import { getNewsArticles as getBackendNewsArticles } from "@/server/services/news.service";
import {
  getAllOpportunities as getBackendOpportunities,
  getClosingSoonOpportunities as getBackendClosingSoonOpportunities,
  getOpportunityBySlug as getBackendOpportunityBySlug,
} from "@/server/services/opportunities.service";
import {
  getCategories as getBackendCategories,
  getSiteSettings as getBackendSiteSettings,
} from "@/server/services/taxonomy.service";
import { ContentServiceError } from "@/server/types/service";
import {
  mapBackendArticleDetailPayload,
  mapBackendDiscoverToFrontend,
  mapBackendGuidesResponseToFrontend,
  mapBackendHomepageToFrontend,
  mapBackendNewsResponseToFrontend,
  mapBackendOpportunitiesResponseToFrontend,
  mapBackendOpportunityDetailPayload,
} from "@/lib/api";
import {
  getAllArticles as getFrontendAllArticles,
  getAllGuides as getFrontendAllGuides,
  getAllOpportunities as getFrontendAllOpportunities,
  getArticleDetail as getFrontendArticleDetail,
  getDiscoverData as getFrontendDiscoverData,
  getHomepageData as getFrontendHomepageData,
  getNewsArticles as getFrontendNewsArticles,
  getOpenOpportunities as getFrontendOpenOpportunities,
  getOpportunityBySlug as getFrontendOpportunityBySlug,
} from "@/services";
import type { Article, NewsRegion, Opportunity } from "@/types/content";
import type {
  ArticleDetailData,
  DiscoverData,
  HomepageData,
  NewsQueryParams,
  OpportunityQueryParams,
} from "@/types/service";

function toPlainJson<T>(value: T): unknown {
  return JSON.parse(JSON.stringify(value));
}

export function shouldUseDirectDatabaseReads(): boolean {
  const rawMode = process.env.NEXT_PUBLIC_QUILL_DATA_SOURCE?.trim().toLowerCase();
  if (rawMode === "mock") {
    return false;
  }
  return isDatabaseConfigured();
}

export async function getServerHomepageData(): Promise<HomepageData> {
  if (!shouldUseDirectDatabaseReads()) {
    return getFrontendHomepageData();
  }

  const [
    settings,
    featuredArticle,
    newsRes,
    featuredGuides,
    trendingArticles,
    closingSoonRes,
    featuredOppsRes,
    categories,
  ] = await Promise.all([
    getBackendSiteSettings(),
    getBackendFeaturedArticle(),
    getBackendNewsArticles({ pageSize: 6 }),
    getBackendArticlesByPlacement("homepage_guides", 4),
    getBackendArticlesByPlacement("trending", 6),
    getBackendClosingSoonOpportunities(6),
    getBackendOpportunities({
      featured: true,
      availability: "open",
      pageSize: 12,
    }),
    getBackendCategories(),
  ]);

  const payload = composeHomepagePayload({
    settings,
    featuredArticle,
    latestNews: newsRes.items,
    featuredGuides,
    trendingArticles,
    closingSoonOpportunities: closingSoonRes.items,
    featuredOpportunities: featuredOppsRes.items,
    categories,
  });

  return mapBackendHomepageToFrontend(toPlainJson(payload), "/api/v1/homepage");
}

export async function getServerDiscoverData(): Promise<DiscoverData> {
  if (!shouldUseDirectDatabaseReads()) {
    return getFrontendDiscoverData();
  }

  const [articlesRes, oppsRes] = await Promise.all([
    getBackendArticles({ pageSize: 50 }),
    getBackendOpportunities({ availability: "open", pageSize: 50 }),
  ]);

  return mapBackendDiscoverToFrontend(
    toPlainJson(serializePublicPaginated(articlesRes, serializePublicArticle)),
    toPlainJson(serializePublicPaginated(oppsRes, serializePublicOpportunity))
  );
}

export async function getServerAllArticles(): Promise<Article[]> {
  if (!shouldUseDirectDatabaseReads()) {
    return getFrontendAllArticles();
  }

  const discover = await getServerDiscoverData();
  return discover.articles;
}

export async function getServerArticleDetail(
  slug: string
): Promise<ArticleDetailData | null> {
  if (!shouldUseDirectDatabaseReads()) {
    return getFrontendArticleDetail(slug);
  }

  const trimmedSlug = slug.trim();
  if (!trimmedSlug) return null;

  let cleanSlug: string;
  try {
    cleanSlug = parseSlugParam(trimmedSlug, "Article");
  } catch (err) {
    if (err instanceof ContentServiceError && err.code === "VALIDATION_ERROR") {
      return null;
    }
    throw err;
  }

  const article = await getBackendArticleBySlug(cleanSlug);
  if (!article) {
    return null;
  }

  const related = await getBackendRelatedArticles(article, 3);
  const payload = {
    article: serializePublicArticle(article),
    related: related.map(serializePublicArticle),
  };

  return mapBackendArticleDetailPayload(
    toPlainJson(payload),
    `/api/v1/articles/${encodeURIComponent(cleanSlug)}`
  );
}

export async function getServerAllGuides(limit?: number): Promise<Article[]> {
  if (!shouldUseDirectDatabaseReads()) {
    return getFrontendAllGuides(limit);
  }

  const pageSize =
    typeof limit === "number" && Number.isFinite(limit)
      ? Math.min(50, Math.max(1, Math.floor(limit)))
      : 50;

  const data = await getBackendArticles({
    contentType: "guide",
    pageSize,
  });
  return mapBackendGuidesResponseToFrontend(
    toPlainJson(serializePublicPaginated(data, serializePublicArticle)),
    "/api/v1/guides"
  ).items;
}

export async function getServerNewsArticles(
  params?: NewsQueryParams
): Promise<Article[]> {
  if (!shouldUseDirectDatabaseReads()) {
    return getFrontendNewsArticles(params);
  }

  const pageSize =
    typeof params?.limit === "number" && Number.isFinite(params.limit)
      ? Math.min(50, Math.max(1, Math.floor(params.limit)))
      : 50;
  const page =
    typeof params?.page === "number" && Number.isFinite(params.page)
      ? Math.max(1, Math.floor(params.page))
      : undefined;

  const data = await getBackendNewsArticles({
    region:
      params?.region === "Nigeria" || params?.region === "International"
        ? (params.region as NewsRegion)
        : undefined,
    categorySlug: params?.category,
    page,
    pageSize,
  });

  return mapBackendNewsResponseToFrontend(
    toPlainJson(serializePublicPaginated(data, serializePublicArticle)),
    "/api/v1/news"
  ).items;
}

export async function getServerOpenOpportunities(
  params?: OpportunityQueryParams
): Promise<Opportunity[]> {
  if (!shouldUseDirectDatabaseReads()) {
    return params
      ? getFrontendAllOpportunities({ includeClosed: false, ...params })
      : getFrontendOpenOpportunities();
  }

  const pageSize =
    typeof params?.limit === "number" && Number.isFinite(params.limit)
      ? Math.min(50, Math.max(1, Math.floor(params.limit)))
      : 50;
  const page =
    typeof params?.page === "number" && Number.isFinite(params.page)
      ? Math.max(1, Math.floor(params.page))
      : undefined;

  let availability: "open" | "closing_soon" | "expired" | "all" = "open";
  if (params?.status === "closing-soon") {
    availability = "closing_soon";
  } else if (params?.status === "closed") {
    availability = "expired";
  } else if (params?.status === "open") {
    availability = "open";
  } else if (params?.includeClosed === true) {
    availability = "all";
  }

  const opportunityType = params?.type
    ? (params.type.toLowerCase() as
        | "scholarship"
        | "fellowship"
        | "grant"
        | "internship")
    : undefined;

  const data = await getBackendOpportunities({
    opportunityType,
    availability,
    region: params?.region,
    sort: params?.sort,
    page,
    pageSize,
  });

  return mapBackendOpportunitiesResponseToFrontend(
    toPlainJson(serializePublicPaginated(data, serializePublicOpportunity)),
    "/api/v1/opportunities"
  ).items;
}

export async function getServerAllOpportunities(): Promise<Opportunity[]> {
  if (!shouldUseDirectDatabaseReads()) {
    return getFrontendAllOpportunities();
  }

  const discover = await getServerDiscoverData();
  return discover.opportunities;
}

export async function getServerOpportunityBySlug(
  slug: string
): Promise<Opportunity | null> {
  if (!shouldUseDirectDatabaseReads()) {
    return getFrontendOpportunityBySlug(slug);
  }

  const trimmedSlug = slug.trim();
  if (!trimmedSlug) return null;

  let cleanSlug: string;
  try {
    cleanSlug = parseSlugParam(trimmedSlug, "Opportunity");
  } catch (err) {
    if (err instanceof ContentServiceError && err.code === "VALIDATION_ERROR") {
      return null;
    }
    throw err;
  }

  const opp = await getBackendOpportunityBySlug(cleanSlug);
  if (!opp) {
    return null;
  }

  return mapBackendOpportunityDetailPayload(
    toPlainJson(serializePublicOpportunity(opp)),
    `/api/v1/opportunities/${encodeURIComponent(cleanSlug)}`
  );
}
