import type {
  Article,
  CategorySummary,
  HomepagePayload,
  Opportunity,
  PaginatedResult,
  PublicArticle,
  PublicOpportunity,
  PublicSearchResults,
  SearchResults,
  SiteSettingsMap,
} from "../types/domain.ts";

export function serializePublicArticle(article: Article): PublicArticle {
  return {
    id: article.id,
    slug: article.slug,
    contentType: article.contentType,
    title: article.title,
    summary: article.summary,
    bodyMarkdown: article.bodyMarkdown,
    coverImageUrl: article.coverImageUrl ?? null,
    coverImageAlt: article.coverImageAlt ?? null,
    category: article.category ?? null,
    author: article.author ?? null,
    topics: Array.isArray(article.topics) ? article.topics : [],
    tags: Array.isArray(article.tags) ? article.tags : [],
    region: article.region ?? null,
    sourceName: article.sourceName ?? null,
    sourceUrl: article.sourceUrl ?? null,
    sources: Array.isArray(article.sources) ? article.sources : [],
    placements: Array.isArray(article.placements) ? article.placements : [],
    readingTimeMinutes: article.readingTimeMinutes,
    status: article.status,
    publishedAt: article.publishedAt ?? null,
    seoTitle: article.seoTitle ?? null,
    seoDescription: article.seoDescription ?? null,
    createdAt: article.createdAt,
    updatedAt: article.updatedAt,
  };
}

export function serializePublicOpportunity(
  opportunity: Opportunity
): PublicOpportunity {
  return {
    id: opportunity.id,
    slug: opportunity.slug,
    opportunityType: opportunity.opportunityType,
    title: opportunity.title,
    providerName: opportunity.providerName,
    summary: opportunity.summary,
    descriptionMarkdown: opportunity.descriptionMarkdown,
    eligibilityMarkdown: opportunity.eligibilityMarkdown ?? null,
    requirementsMarkdown: opportunity.requirementsMarkdown ?? null,
    benefitsMarkdown: opportunity.benefitsMarkdown ?? null,
    eligibleCountries: Array.isArray(opportunity.eligibleCountries)
      ? opportunity.eligibleCountries
      : [],
    eligibleRegions: Array.isArray(opportunity.eligibleRegions)
      ? opportunity.eligibleRegions
      : [],
    disciplines: Array.isArray(opportunity.disciplines)
      ? opportunity.disciplines
      : [],
    degreeLevel: opportunity.degreeLevel ?? null,
    fundingType: opportunity.fundingType ?? null,
    fundingAmount: opportunity.fundingAmount ?? null,
    workMode: opportunity.workMode ?? null,
    duration: opportunity.duration ?? null,
    location: opportunity.location ?? null,
    skills: Array.isArray(opportunity.skills) ? opportunity.skills : [],
    deadlineType: opportunity.deadlineType,
    deadlineAt: opportunity.deadlineAt ?? null,
    sourceUrl: opportunity.sourceUrl,
    applicationUrl: opportunity.applicationUrl,
    verificationStatus: opportunity.verificationStatus,
    verifiedAt: opportunity.verifiedAt ?? null,
    status: opportunity.status,
    effectiveStatus: opportunity.effectiveStatus,
    isFeatured: Boolean(opportunity.isFeatured),
    tags: Array.isArray(opportunity.tags) ? opportunity.tags : [],
    publishedAt: opportunity.publishedAt ?? null,
    seoTitle: opportunity.seoTitle ?? null,
    seoDescription: opportunity.seoDescription ?? null,
    createdAt: opportunity.createdAt,
    updatedAt: opportunity.updatedAt,
  };
}

export function serializePublicPaginated<T, R>(
  result: PaginatedResult<T>,
  serializeItem: (item: T) => R
): PaginatedResult<R> {
  return {
    items: result.items.map(serializeItem),
    pagination: result.pagination,
  };
}

export function serializePublicSearchResults(
  results: SearchResults,
  limit: number
): PublicSearchResults {
  const articles = results.articles.map(serializePublicArticle);
  const opportunities = results.opportunities.map(serializePublicOpportunity);

  return {
    query: results.query,
    articles,
    opportunities,
    totalCount: results.totalCount,
    limit,
    hasMore: results.totalCount > articles.length + opportunities.length,
  };
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export function composeHomepagePayload(input: {
  settings: SiteSettingsMap;
  featuredArticle: Article | null;
  latestNews: Article[];
  featuredGuides: Article[];
  trendingArticles: Article[];
  closingSoonOpportunities: Opportunity[];
  featuredOpportunities: Opportunity[];
  categories: CategorySummary[];
}): HomepagePayload {
  const featuredArticle = input.featuredArticle
    ? serializePublicArticle(input.featuredArticle)
    : null;

  const latestNews = dedupeById(input.latestNews)
    .slice(0, 6)
    .map(serializePublicArticle);

  const featuredGuides = dedupeById(input.featuredGuides)
    .slice(0, 4)
    .map(serializePublicArticle);

  const trendingArticles = dedupeById(input.trendingArticles)
    .filter((item) => item.id !== featuredArticle?.id)
    .slice(0, 4)
    .map(serializePublicArticle);

  const closingSoonOpportunities = dedupeById(input.closingSoonOpportunities)
    .slice(0, 6)
    .map(serializePublicOpportunity);

  const closingSoonIds = new Set(closingSoonOpportunities.map((item) => item.id));
  const dedupedFeaturedOpps = dedupeById(input.featuredOpportunities).filter(
    (item) => !closingSoonIds.has(item.id)
  );
  const featuredOpportunities = (
    dedupedFeaturedOpps.length > 0
      ? dedupedFeaturedOpps
      : dedupeById(input.featuredOpportunities)
  )
    .slice(0, 6)
    .map(serializePublicOpportunity);

  return {
    settings: input.settings,
    featuredArticle,
    latestNews,
    featuredGuides,
    trendingArticles,
    closingSoonOpportunities,
    featuredOpportunities,
    categories: input.categories,
  };
}
