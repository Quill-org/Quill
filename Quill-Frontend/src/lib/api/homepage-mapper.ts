import type {
  Article,
  ContentPlacement,
  ContentType,
  NewsRegion,
  Opportunity,
  OpportunityStatus,
  OpportunityType,
} from "../../types/content.ts";
import type { HomepageData } from "../../types/service.ts";
import { ApiError } from "./errors.ts";

export interface BackendCategorySummary {
  id?: string;
  name?: string;
  slug?: string;
  description?: string | null;
  sectionScope?: string;
}

export interface BackendAuthorSummary {
  id?: string;
  name?: string;
  slug?: string;
  roleTitle?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
}

export interface BackendArticleSource {
  label?: string;
  url?: string;
  keyword?: string;
}

export interface BackendTagSummary {
  id?: string;
  name?: string;
  slug?: string;
}

export interface BackendArticle {
  id?: string;
  slug: string;
  contentType?: string;
  title: string;
  summary?: string | null;
  bodyMarkdown?: string | null;
  coverImageUrl?: string | null;
  coverImageAlt?: string | null;
  category?: BackendCategorySummary | null;
  author?: BackendAuthorSummary | null;
  topics?: unknown;
  tags?: unknown;
  region?: string | null;
  sourceName?: string | null;
  sourceUrl?: string | null;
  sources?: unknown;
  placements?: unknown;
  readingTimeMinutes?: number | null;
  publishedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface BackendOpportunity {
  id?: string;
  slug: string;
  opportunityType?: string;
  title: string;
  providerName?: string | null;
  summary?: string | null;
  descriptionMarkdown?: string | null;
  eligibilityMarkdown?: string | null;
  requirementsMarkdown?: string | null;
  benefitsMarkdown?: string | null;
  eligibleCountries?: unknown;
  eligibleRegions?: unknown;
  disciplines?: unknown;
  degreeLevel?: string | null;
  fundingType?: string | null;
  fundingAmount?: string | null;
  workMode?: string | null;
  duration?: string | null;
  location?: string | null;
  skills?: unknown;
  deadlineType?: string | null;
  deadlineAt?: string | null;
  sourceUrl?: string | null;
  applicationUrl?: string | null;
  verificationStatus?: string | null;
  verifiedAt?: string | null;
  effectiveStatus?: string | null;
  status?: string | null;
}

export interface BackendHomepageResponse {
  featuredArticle: BackendArticle | null;
  latestNews: BackendArticle[];
  featuredGuides: BackendArticle[];
  trendingArticles: BackendArticle[];
  closingSoonOpportunities: BackendOpportunity[];
  featuredOpportunities: BackendOpportunity[];
}

export interface BackendPaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface BackendPaginatedArticlesResponse {
  items: BackendArticle[];
  pagination: BackendPaginationMeta;
}

export interface BackendPaginatedOpportunitiesResponse {
  items: BackendOpportunity[];
  pagination: BackendPaginationMeta;
}

const LONG_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function formatBackendDate(
  rawDate: string | null | undefined,
  fallback = ""
): string {
  if (!rawDate || typeof rawDate !== "string") return fallback;
  const trimmed = rawDate.trim();
  if (!trimmed) return fallback;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    return trimmed;
  }
  return LONG_DATE_FORMATTER.format(new Date(parsed));
}

function mapContentType(rawType: string | undefined): ContentType {
  if (rawType === "news" || rawType === "guide" || rawType === "article") {
    return rawType;
  }
  return "article";
}

function mapPlacements(rawPlacements: unknown): ContentPlacement[] {
  const result = new Set<ContentPlacement>();
  for (const item of asStringArray(rawPlacements)) {
    if (item === "hero") result.add("hero");
    else if (item === "trending" || item === "featured") result.add("latest");
    else if (item === "homepage_news") result.add("news-feed");
    else if (item === "homepage_guides") result.add("guides-index");
  }
  return Array.from(result);
}

function mapRegion(rawRegion: string | null | undefined): NewsRegion | undefined {
  if (!rawRegion) return undefined;
  const normalized = rawRegion.trim().toLowerCase();
  if (normalized === "nigeria") return "Nigeria";
  if (normalized === "international" || normalized === "global") {
    return "International";
  }
  return undefined;
}

function normalizeImageUrl(rawUrl: string | null | undefined): string | undefined {
  if (!rawUrl || typeof rawUrl !== "string") return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function extractBodyParagraphs(markdown: string | null | undefined): string[] {
  if (!markdown || typeof markdown !== "string") return [];
  return markdown
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);
}

function mapOpportunityType(rawType: string | undefined): OpportunityType {
  switch (rawType?.trim().toLowerCase()) {
    case "fellowship":
      return "Fellowship";
    case "grant":
      return "Grant";
    case "internship":
      return "Internship";
    case "scholarship":
    default:
      return "Scholarship";
  }
}

function mapOpportunityStatus(
  effectiveStatus: string | null | undefined,
  status: string | null | undefined
): OpportunityStatus {
  const candidate = (effectiveStatus || status || "").trim().toLowerCase();
  if (candidate === "closing_soon" || candidate === "closing-soon") {
    return "closing-soon";
  }
  if (candidate === "closed" || candidate === "expired") {
    return "closed";
  }
  return "open";
}

function formatFundingLabel(
  fundingAmount: string | null | undefined,
  fundingType: string | null | undefined
): string | undefined {
  if (fundingAmount && fundingAmount.trim()) {
    return fundingAmount.trim();
  }
  switch (fundingType?.trim().toLowerCase()) {
    case "fully_funded":
      return "Fully funded";
    case "partial":
      return "Partial funding";
    case "stipend":
      return "Stipend provided";
    case "paid":
      return "Paid";
    case "unpaid":
      return "Unpaid";
    case "grant":
      return "Grant funding";
    case "varies":
      return "Funding varies";
    default:
      return undefined;
  }
}

function formatOpportunityDeadline(
  deadlineType: string | null | undefined,
  deadlineAt: string | null | undefined
): string {
  const type = deadlineType?.trim().toLowerCase();
  if (type === "rolling") return "Rolling";
  if (type === "ongoing") return "Ongoing";
  return formatBackendDate(deadlineAt, "Rolling");
}

export function assertValidArticleRecord(
  value: unknown,
  fieldPath: string,
  requestUrl: string
): BackendArticle {
  if (
    !isRecord(value) ||
    typeof value.slug !== "string" ||
    !value.slug.trim() ||
    typeof value.title !== "string" ||
    !value.title.trim()
  ) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: `Unexpected article structure received in homepage response (${fieldPath}).`,
      status: null,
      url: requestUrl,
    });
  }
  return value as unknown as BackendArticle;
}

export function validatePaginationMeta(
  raw: unknown,
  resourceLabel: string,
  requestUrl: string
): BackendPaginationMeta {
  if (!isRecord(raw)) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: `Unexpected ${resourceLabel} response: pagination metadata is missing or invalid.`,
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
      message: `Unexpected ${resourceLabel} response: pagination metadata contains invalid bounds.`,
      status: null,
      url: requestUrl,
    });
  }

  return { page, pageSize, total, totalPages };
}

export function validateBackendPaginatedArticles(
  raw: unknown,
  resourceLabel: string,
  requestUrl: string
): BackendPaginatedArticlesResponse {
  if (!isRecord(raw) || !Array.isArray(raw.items)) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: `Unexpected ${resourceLabel} response format received from backend.`,
      status: null,
      url: requestUrl,
    });
  }

  const pagination = validatePaginationMeta(
    raw.pagination,
    resourceLabel,
    requestUrl
  );
  const items = raw.items.map((item, idx) =>
    assertValidArticleRecord(item, `items[${idx}]`, requestUrl)
  );

  return { items, pagination };
}

export function assertValidOpportunityRecord(
  value: unknown,
  fieldPath: string,
  requestUrl: string
): BackendOpportunity {
  if (
    !isRecord(value) ||
    typeof value.slug !== "string" ||
    !value.slug.trim() ||
    typeof value.title !== "string" ||
    !value.title.trim()
  ) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: `Unexpected opportunity structure received in ${fieldPath}.`,
      status: null,
      url: requestUrl,
    });
  }
  return value as unknown as BackendOpportunity;
}

export function validateBackendPaginatedOpportunities(
  raw: unknown,
  resourceLabel: string,
  requestUrl: string
): BackendPaginatedOpportunitiesResponse {
  if (!isRecord(raw) || !Array.isArray(raw.items)) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: `Unexpected ${resourceLabel} response format received from backend.`,
      status: null,
      url: requestUrl,
    });
  }

  const pagination = validatePaginationMeta(
    raw.pagination,
    resourceLabel,
    requestUrl
  );

  const items = raw.items.map((item, idx) =>
    assertValidOpportunityRecord(
      item,
      `${resourceLabel} response (items[${idx}])`,
      requestUrl
    )
  );

  return { items, pagination };
}

function assertValidArticleArray(
  value: unknown,
  fieldName: string,
  requestUrl: string
): BackendArticle[] {
  if (!Array.isArray(value)) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: `Unexpected homepage response: "${fieldName}" must be an array.`,
      status: null,
      url: requestUrl,
    });
  }
  return value.map((item, idx) =>
    assertValidArticleRecord(item, `${fieldName}[${idx}]`, requestUrl)
  );
}

function assertValidOpportunityArray(
  value: unknown,
  fieldName: string,
  requestUrl: string
): BackendOpportunity[] {
  if (!Array.isArray(value)) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: `Unexpected homepage response: "${fieldName}" must be an array.`,
      status: null,
      url: requestUrl,
    });
  }
  return value.map((item, idx) => {
    if (
      !isRecord(item) ||
      typeof item.slug !== "string" ||
      !item.slug.trim() ||
      typeof item.title !== "string" ||
      !item.title.trim()
    ) {
      throw new ApiError({
        code: "INVALID_RESPONSE",
        message: `Unexpected opportunity structure received in homepage response (${fieldName}[${idx}]).`,
        status: null,
        url: requestUrl,
      });
    }
    return item as unknown as BackendOpportunity;
  });
}

export function validateBackendHomepagePayload(
  raw: unknown,
  requestUrl = "/api/v1/homepage"
): BackendHomepageResponse {
  if (!isRecord(raw)) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected homepage response format received from backend.",
      status: null,
      url: requestUrl,
    });
  }

  const featuredArticle =
    raw.featuredArticle === null || raw.featuredArticle === undefined
      ? null
      : assertValidArticleRecord(
          raw.featuredArticle,
          "featuredArticle",
          requestUrl
        );

  return {
    featuredArticle,
    latestNews: assertValidArticleArray(raw.latestNews, "latestNews", requestUrl),
    featuredGuides: assertValidArticleArray(
      raw.featuredGuides,
      "featuredGuides",
      requestUrl
    ),
    trendingArticles: assertValidArticleArray(
      raw.trendingArticles,
      "trendingArticles",
      requestUrl
    ),
    closingSoonOpportunities: assertValidOpportunityArray(
      raw.closingSoonOpportunities,
      "closingSoonOpportunities",
      requestUrl
    ),
    featuredOpportunities: assertValidOpportunityArray(
      raw.featuredOpportunities,
      "featuredOpportunities",
      requestUrl
    ),
  };
}

export function mapBackendArticleToFrontend(raw: BackendArticle): Article {
  const readingMinutes =
    typeof raw.readingTimeMinutes === "number" &&
    Number.isFinite(raw.readingTimeMinutes) &&
    raw.readingTimeMinutes > 0
      ? Math.round(raw.readingTimeMinutes)
      : 1;

  const summary = typeof raw.summary === "string" ? raw.summary.trim() : "";

  return {
    ...(typeof raw.id === "string" && raw.id.trim() ? { id: raw.id.trim() } : {}),
    slug: raw.slug.trim(),
    title: raw.title.trim(),
    excerpt: summary,
    contentType: mapContentType(raw.contentType),
    ...(raw.contentType === "discover" ? { engagementType: "discover" as const } : {}),
    placements: mapPlacements(raw.placements),
    category: raw.category?.name?.trim() || "Editorial",
    topics: asStringArray(raw.topics),
    region: mapRegion(raw.region),
    publishedAt: formatBackendDate(raw.publishedAt ?? raw.createdAt, "Recently published"),
    readingTime: `${readingMinutes} min read`,
    image: normalizeImageUrl(raw.coverImageUrl),
    imageAlt: raw.coverImageAlt?.trim() || raw.title.trim(),
    author: {
      name: raw.author?.name?.trim() || "Quill Editorial Desk",
      role: raw.author?.roleTitle?.trim() || "Editorial Staff",
    },
    body: extractBodyParagraphs(raw.bodyMarkdown),
  };
}

export function mapBackendOpportunityToFrontend(
  raw: BackendOpportunity
): Opportunity {
  const regions = asStringArray(raw.eligibleRegions);
  const summary = typeof raw.summary === "string" ? raw.summary.trim() : "";

  return {
    ...(typeof raw.id === "string" && raw.id.trim() ? { id: raw.id.trim() } : {}),
    slug: raw.slug.trim(),
    title: raw.title.trim(),
    organization: raw.providerName?.trim() || "Verified Provider",
    type: mapOpportunityType(raw.opportunityType),
    status: mapOpportunityStatus(raw.effectiveStatus, raw.status),
    deadline: formatOpportunityDeadline(raw.deadlineType, raw.deadlineAt),
    location: raw.location?.trim() || regions[0] || "Global",
    funding: formatFundingLabel(raw.fundingAmount, raw.fundingType),
    eligibility:
      raw.eligibilityMarkdown?.trim() ||
      (regions.length > 0 ? regions.join(", ") : "See brief for eligibility details."),
    applicationUrl: normalizeImageUrl(raw.applicationUrl),
    summary,
    details: summary ? [summary] : [],
    applicationChecklist: [],
  };
}

function dedupeOpportunitiesBySlug(items: Opportunity[]): Opportunity[] {
  const seen = new Set<string>();
  const out: Opportunity[] = [];
  for (const item of items) {
    if (seen.has(item.slug)) continue;
    seen.add(item.slug);
    out.push(item);
  }
  return out;
}

export function mapBackendHomepageToFrontend(
  rawPayload: unknown,
  requestUrl = "/api/v1/homepage"
): HomepageData {
  const valid = validateBackendHomepagePayload(rawPayload, requestUrl);

  const featuredArticle = valid.featuredArticle
    ? mapBackendArticleToFrontend(valid.featuredArticle)
    : null;
  const latestStories = valid.trendingArticles.map(mapBackendArticleToFrontend);
  const newsArticles = valid.latestNews.map(mapBackendArticleToFrontend);
  const guidesArticles = valid.featuredGuides.map(mapBackendArticleToFrontend);
  const openOpportunities = dedupeOpportunitiesBySlug([
    ...valid.closingSoonOpportunities.map(mapBackendOpportunityToFrontend),
    ...valid.featuredOpportunities.map(mapBackendOpportunityToFrontend),
  ]);

  return {
    featuredArticle,
    latestStories,
    openOpportunities,
    newsArticles,
    guidesArticles,
  };
}

/**
 * Produces a visitor-safe message for homepage API failures without
 * exposing internal stack traces, URLs, credentials, or raw server details.
 */
export function toSafeHomepageErrorMessage(error: {
  code?: string;
  message?: string;
}): string {
  switch (error.code) {
    case "CONFIGURATION_ERROR":
      return "The editorial API connection is not configured correctly yet. Please check the application configuration.";
    case "TIMEOUT_ERROR":
      return "The editorial service took too long to respond. Please try again in a moment.";
    case "NETWORK_ERROR":
      return "Unable to reach the editorial service right now. Please verify the API connection and try again.";
    case "RATE_LIMITED":
      return "Too many requests were sent in a short period. Please pause briefly and try again.";
    case "INVALID_RESPONSE":
      return "The editorial service returned an unexpected response format.";
    default:
      return "Homepage content could not be loaded from the editorial service right now.";
  }
}
