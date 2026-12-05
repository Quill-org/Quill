import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_SEARCH_LIMIT,
  MAX_SEARCH_LIMIT,
  MAX_TAXONOMY_LIMIT,
  newsletterTokenBodySchema,
  parseArticlesQuery,
  parseDetailQuery,
  parseHealthQuery,
  parseOpportunitiesQuery,
  parseSearchQuery,
  parseSlugParam,
  parseTaxonomyQuery,
} from "../src/server/lib/validation/public-api.ts";
import {
  composeHomepagePayload,
  serializePublicArticle,
  serializePublicOpportunity,
  serializePublicPaginated,
  serializePublicSearchResults,
} from "../src/server/lib/public-serializers.ts";
import { ContentServiceError } from "../src/server/types/service.ts";
import type { Article, Opportunity, SiteSettingsMap } from "../src/server/types/domain.ts";

function expectValidationError(fn: () => unknown) {
  assert.throws(
    fn,
    (err: unknown) =>
      err instanceof ContentServiceError && err.code === "VALIDATION_ERROR"
  );
}

function makeSampleArticle(overrides: Partial<Article> = {}): Article {
  return {
    id: "cnt_1",
    slug: "sample-article",
    contentType: "article",
    title: "Sample Editorial Headline",
    summary: "A concise editorial summary for verification.",
    bodyMarkdown: "# Heading\n\nBody paragraph content here.",
    coverImageUrl: null,
    coverImageAlt: null,
    category: {
      id: "cat_1",
      name: "Research",
      slug: "research",
      description: null,
      sectionScope: "all",
    },
    author: {
      id: "aut_1",
      name: "Editorial Desk",
      slug: "editorial-desk",
      roleTitle: "Senior Editor",
      bio: null,
      avatarUrl: null,
    },
    topics: ["policy", "research"],
    tags: [{ id: "tag_1", name: "Policy", slug: "policy" }],
    region: "Global",
    sourceName: null,
    sourceUrl: null,
    sources: [],
    placements: ["featured"],
    readingTimeMinutes: 3,
    status: "published",
    publishedAt: "2026-12-01T10:00:00.000Z",
    scheduledFor: "2026-12-05T10:00:00.000Z",
    seoTitle: null,
    seoDescription: null,
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

function makeSampleOpportunity(overrides: Partial<Opportunity> = {}): Opportunity {
  return {
    id: "opp_1",
    slug: "sample-fellowship",
    opportunityType: "fellowship",
    title: "Global Research Fellowship",
    providerName: "Global Policy Institute",
    summary: "Research fellowship supporting emerging policy scholars.",
    descriptionMarkdown: "Detailed description of the fellowship program.",
    eligibilityMarkdown: null,
    requirementsMarkdown: null,
    benefitsMarkdown: null,
    eligibleCountries: ["Global"],
    eligibleRegions: ["Global"],
    disciplines: ["Public Policy"],
    degreeLevel: null,
    fundingType: "fully_funded",
    fundingAmount: "$40,000",
    workMode: "remote",
    duration: "12 months",
    location: "Remote",
    skills: ["Research"],
    deadlineType: "fixed",
    deadlineAt: "2027-02-01T00:00:00.000Z",
    sourceUrl: "https://example.org/source",
    applicationUrl: "https://example.org/apply",
    verificationStatus: "verified",
    verifiedAt: "2026-12-01T08:00:00.000Z",
    status: "published",
    effectiveStatus: "open",
    isFeatured: true,
    tags: [],
    publishedAt: "2026-12-01T08:00:00.000Z",
    seoTitle: null,
    seoDescription: null,
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-01T08:00:00.000Z",
    ...overrides,
  };
}

const SAMPLE_SETTINGS: SiteSettingsMap = {
  siteName: "Quill",
  tagline: "Editorial & Opportunities",
  heroHeadline: "Headline",
  heroSubheadline: "Subheadline",
  announcementText: "",
  announcementHref: "",
  contactEmail: "editorial@quill.example",
};

test("Phase 4: Article query parser supports valid params, limit alias, and rejects invalid boundary/enum inputs", () => {
  const valid = parseArticlesQuery(
    new URLSearchParams("type=guide&category=research&sort=oldest&page=2&limit=12")
  );
  assert.deepEqual(valid, {
    contentType: "guide",
    categorySlug: "research",
    topic: undefined,
    region: undefined,
    placement: undefined,
    query: undefined,
    sort: "oldest",
    page: 2,
    pageSize: 12,
  });

  // Matching pageSize and limit succeeds; conflicting values fail
  const matchingLimits = parseArticlesQuery(
    new URLSearchParams("pageSize=10&limit=10")
  );
  assert.equal(matchingLimits.pageSize, 10);
  expectValidationError(() =>
    parseArticlesQuery(new URLSearchParams("pageSize=10&limit=12"))
  );

  // Boundary checks
  expectValidationError(() => parseArticlesQuery(new URLSearchParams("page=0")));
  expectValidationError(() => parseArticlesQuery(new URLSearchParams("page=-1")));
  expectValidationError(() => parseArticlesQuery(new URLSearchParams("page=1.5")));
  expectValidationError(() => parseArticlesQuery(new URLSearchParams("page=abc")));
  expectValidationError(() => parseArticlesQuery(new URLSearchParams("limit=1000")));
  expectValidationError(() => parseArticlesQuery(new URLSearchParams("limit=0")));

  // Invalid enums & forbidden public status filter
  expectValidationError(() => parseArticlesQuery(new URLSearchParams("type=bogus")));
  expectValidationError(() => parseArticlesQuery(new URLSearchParams("placement=sidebar")));
  expectValidationError(() => parseArticlesQuery(new URLSearchParams("sort=popular")));
  expectValidationError(() => parseArticlesQuery(new URLSearchParams("status=draft")));

  // Fixed section type check
  const fixedNews = parseArticlesQuery(new URLSearchParams("type=news&page=1"), {
    fixedContentType: "news",
  });
  assert.equal(fixedNews.contentType, "news");
  expectValidationError(() =>
    parseArticlesQuery(new URLSearchParams("type=guide"), {
      fixedContentType: "news",
    })
  );
});

test("Phase 4: Slug, detail, and health query parsers validate inputs strictly", () => {
  assert.equal(parseSlugParam("africa-climate-brief-2026"), "africa-climate-brief-2026");
  expectValidationError(() => parseSlugParam("Invalid_Slug"));
  expectValidationError(() => parseSlugParam("../secret"));
  expectValidationError(() => parseSlugParam("a"));

  assert.deepEqual(parseDetailQuery(new URLSearchParams("")), {
    includeRelated: false,
  });
  assert.deepEqual(parseDetailQuery(new URLSearchParams("includeRelated=1")), {
    includeRelated: true,
  });
  assert.deepEqual(parseDetailQuery(new URLSearchParams("includeRelated=false")), {
    includeRelated: false,
  });
  expectValidationError(() =>
    parseDetailQuery(new URLSearchParams("includeRelated=maybe"))
  );

  assert.deepEqual(parseHealthQuery(new URLSearchParams("settings=true")), {
    includeSettings: true,
  });
  expectValidationError(() =>
    parseHealthQuery(new URLSearchParams("settings=invalid"))
  );
});

test("Phase 4: Opportunity query parser enforces valid enums, flags, sort, and bounds", () => {
  const parsed = parseOpportunitiesQuery(
    new URLSearchParams(
      "type=scholarship&fundingType=fully_funded&workMode=remote&availability=closing_soon&featured=1&sort=latest&page=3&limit=15"
    )
  );
  assert.deepEqual(parsed, {
    opportunityType: "scholarship",
    region: undefined,
    fundingType: "fully_funded",
    workMode: "remote",
    availability: "closing_soon",
    featured: true,
    query: undefined,
    sort: "latest",
    page: 3,
    pageSize: 15,
  });

  expectValidationError(() =>
    parseOpportunitiesQuery(new URLSearchParams("type=bursary"))
  );
  expectValidationError(() =>
    parseOpportunitiesQuery(new URLSearchParams("fundingType=free"))
  );
  expectValidationError(() =>
    parseOpportunitiesQuery(new URLSearchParams("workMode=async"))
  );
  expectValidationError(() =>
    parseOpportunitiesQuery(new URLSearchParams("availability=pending"))
  );
  expectValidationError(() =>
    parseOpportunitiesQuery(new URLSearchParams("featured=yes"))
  );
  expectValidationError(() =>
    parseOpportunitiesQuery(new URLSearchParams("sort=salary"))
  );
  expectValidationError(() =>
    parseOpportunitiesQuery(new URLSearchParams("status=draft"))
  );
  expectValidationError(() =>
    parseOpportunitiesQuery(new URLSearchParams("pageSize=51"))
  );
});

test("Phase 4: Search & taxonomy query parsers enforce bounds and reject invalid options", () => {
  const defaultSearch = parseSearchQuery(new URLSearchParams(""));
  assert.deepEqual(defaultSearch, {
    query: "",
    contentType: "all",
    category: undefined,
    region: undefined,
    availability: "all",
    limit: DEFAULT_SEARCH_LIMIT,
  });

  const validSearch = parseSearchQuery(
    new URLSearchParams("q=climate&type=fellowship&availability=open&limit=20")
  );
  assert.equal(validSearch.limit, 20);
  assert.equal(validSearch.contentType, "fellowship");

  expectValidationError(() =>
    parseSearchQuery(new URLSearchParams(`limit=${MAX_SEARCH_LIMIT + 1}`))
  );
  expectValidationError(() =>
    parseSearchQuery(new URLSearchParams(`q=${"x".repeat(161)}`))
  );
  expectValidationError(() =>
    parseSearchQuery(new URLSearchParams("type=invalid"))
  );
  expectValidationError(() =>
    parseSearchQuery(new URLSearchParams("availability=closing_soon"))
  );

  assert.deepEqual(parseTaxonomyQuery(new URLSearchParams("")), {
    kind: "all",
    sectionScope: undefined,
    limit: MAX_TAXONOMY_LIMIT,
  });
  assert.deepEqual(
    parseTaxonomyQuery(new URLSearchParams("kind=categories&sectionScope=news&limit=25")),
    {
      kind: "categories",
      sectionScope: "news",
      limit: 25,
    }
  );
  expectValidationError(() =>
    parseTaxonomyQuery(new URLSearchParams("kind=users"))
  );
  expectValidationError(() =>
    parseTaxonomyQuery(new URLSearchParams("sectionScope=private"))
  );
  expectValidationError(() =>
    parseTaxonomyQuery(new URLSearchParams("limit=101"))
  );
});

test("Phase 4: Public serializers strip internal scheduledFor metadata and compose deduplicated homepage", () => {
  const rawArticle = makeSampleArticle({ id: "hero-1", slug: "hero-story" });
  const serialized = serializePublicArticle(rawArticle);
  assert.equal("scheduledFor" in serialized, false);
  assert.equal(serialized.slug, "hero-story");

  const paginated = serializePublicPaginated(
    {
      items: [rawArticle],
      pagination: { page: 1, pageSize: 24, total: 1, totalPages: 1 },
    },
    serializePublicArticle
  );
  assert.equal("scheduledFor" in paginated.items[0], false);
  assert.equal(paginated.pagination.total, 1);

  const opp1 = makeSampleOpportunity({ id: "opp-1", slug: "closing-soon-opp" });
  const opp2 = makeSampleOpportunity({ id: "opp-2", slug: "featured-only-opp" });
  const serializedOpp = serializePublicOpportunity(opp1);
  assert.equal(serializedOpp.id, "opp-1");

  const homepage = composeHomepagePayload({
    settings: SAMPLE_SETTINGS,
    featuredArticle: rawArticle,
    latestNews: [
      makeSampleArticle({ id: "news-1", contentType: "news" }),
      makeSampleArticle({ id: "news-1", contentType: "news" }),
    ],
    featuredGuides: [makeSampleArticle({ id: "guide-1", contentType: "guide" })],
    trendingArticles: [
      rawArticle, // Should be excluded since it is already featuredArticle
      makeSampleArticle({ id: "trend-1" }),
      makeSampleArticle({ id: "trend-2" }),
      makeSampleArticle({ id: "trend-3" }),
      makeSampleArticle({ id: "trend-4" }),
      makeSampleArticle({ id: "trend-5" }),
    ],
    closingSoonOpportunities: [opp1],
    featuredOpportunities: [opp1, opp2],
    categories: [],
  });

  assert.equal(homepage.latestNews.length, 1);
  assert.deepEqual(
    homepage.trendingArticles.map((item) => item.id),
    ["trend-1", "trend-2", "trend-3", "trend-4"]
  );
  assert.deepEqual(
    homepage.featuredOpportunities.map((item) => item.id),
    ["opp-2"]
  );

  // Empty state safety
  const emptyHomepage = composeHomepagePayload({
    settings: SAMPLE_SETTINGS,
    featuredArticle: null,
    latestNews: [],
    featuredGuides: [],
    trendingArticles: [],
    closingSoonOpportunities: [],
    featuredOpportunities: [],
    categories: [],
  });
  assert.equal(emptyHomepage.featuredArticle, null);
  assert.deepEqual(emptyHomepage.latestNews, []);

  // Search serializer hasMore computation
  const searchPayload = serializePublicSearchResults(
    {
      query: "climate",
      articles: [rawArticle],
      opportunities: [opp1],
      totalCount: 5,
    },
    12
  );
  assert.equal(searchPayload.hasMore, true);
  assert.equal(searchPayload.limit, 12);
  assert.equal("scheduledFor" in searchPayload.articles[0], false);
});

test("Phase 4: Newsletter POST token body schema rejects malformed or extra fields", () => {
  assert.equal(newsletterTokenBodySchema.safeParse({ token: "abc123" }).success, true);
  assert.equal(newsletterTokenBodySchema.safeParse({ token: "  " }).success, false);
  assert.equal(
    newsletterTokenBodySchema.safeParse({ token: "abc123", extra: true }).success,
    false
  );
  assert.equal(newsletterTokenBodySchema.safeParse(null).success, false);
});
