import test from "node:test";
import assert from "node:assert/strict";

import { isApiError } from "../src/lib/api/errors.ts";
import {
  mapBackendHomepageToFrontend,
  toSafeHomepageErrorMessage,
} from "../src/lib/api/homepage-mapper.ts";
import { createApiContentProvider } from "../src/services/providers/apiProvider.ts";
import { selectContentProvider } from "../src/services/providers/selector.ts";
import type { ContentProvider } from "../src/services/providers/types.ts";

function jsonEnvelope(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ ok: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("apiContentProvider.getHomepageData calls /api/v1/homepage and maps full backend payload", async () => {
  const requestedUrls: string[] = [];
  const requestedCredentials: Array<RequestCredentials | undefined> = [];

  const backendPayload = {
    settings: {
      siteName: "Quill",
      tagline: "Editorial",
      heroHeadline: "Hero",
      heroSubheadline: "Sub",
      announcementText: "",
      announcementHref: "",
      contactEmail: "editorial@quill.example",
    },
    featuredArticle: {
      id: "cnt_hero",
      slug: "nigerian-grid-reform-2026",
      contentType: "article",
      title: "Inside Nigeria's Power Grid Transition",
      summary: "An examination of regional grid decentralisation and mini-grid policy.",
      bodyMarkdown: "Paragraph one.\n\nParagraph two.",
      coverImageUrl: "https://cdn.example.com/grid.jpg",
      coverImageAlt: "Transmission substation at dusk",
      category: { id: "cat_1", name: "Energy", slug: "energy" },
      author: {
        id: "aut_1",
        name: "Amaka Okafor",
        slug: "amaka-okafor",
        roleTitle: "Senior Energy Correspondent",
      },
      topics: ["grid", "infrastructure"],
      region: "Nigeria",
      placements: ["hero", "featured"],
      readingTimeMinutes: 7,
      publishedAt: "2026-11-28T10:00:00.000Z",
    },
    trendingArticles: [
      {
        id: "cnt_trend_1",
        slug: "research-grant-landscape",
        contentType: "discover",
        title: "Research Funding Benchmarks",
        summary: "Tracking regional grant disbursements.",
        bodyMarkdown: "Single paragraph.",
        coverImageUrl: null,
        coverImageAlt: null,
        category: null,
        author: null,
        topics: [],
        region: "Global",
        placements: ["trending"],
        readingTimeMinutes: 4,
        publishedAt: "2026-11-20T00:00:00.000Z",
      },
    ],
    latestNews: [
      {
        id: "cnt_news_1",
        slug: "west-africa-fiber-cable",
        contentType: "news",
        title: "New Subsea Fiber Capacity Reaches Lagos",
        summary: "Coastal connectivity redundancy improves.",
        bodyMarkdown: "Dispatch body.",
        coverImageUrl: "https://cdn.example.com/fiber.jpg",
        category: { name: "Technology" },
        author: { name: "Quill Newsroom" },
        topics: ["telecoms"],
        region: "Nigeria",
        placements: ["homepage_news"],
        readingTimeMinutes: 2,
        publishedAt: "2026-12-01T08:00:00.000Z",
      },
    ],
    featuredGuides: [
      {
        id: "cnt_guide_1",
        slug: "scholarship-sop-checklist",
        contentType: "guide",
        title: "Writing a Research Statement of Purpose",
        summary: "Structured guidance for postgraduate applicants.",
        bodyMarkdown: "Guide body.",
        category: { name: "Education" },
        author: { name: "Guides Desk" },
        topics: ["scholarships"],
        placements: ["homepage_guides"],
        readingTimeMinutes: 9,
        publishedAt: "2026-11-15T12:00:00.000Z",
      },
    ],
    closingSoonOpportunities: [
      {
        id: "opp_1",
        slug: "gates-cambridge-2027",
        opportunityType: "scholarship",
        title: "Gates Cambridge Scholarship",
        providerName: "Gates Cambridge Trust",
        summary: "Full-cost postgraduate funding at Cambridge.",
        eligibleRegions: ["International"],
        fundingType: "fully_funded",
        fundingAmount: null,
        location: "Cambridge, UK",
        deadlineType: "fixed",
        deadlineAt: "2026-12-09T23:59:59.000Z",
        applicationUrl: "https://example.org/apply",
        effectiveStatus: "closing_soon",
        status: "published",
      },
    ],
    featuredOpportunities: [
      // Duplicate slug should be deduplicated cleanly
      {
        id: "opp_1",
        slug: "gates-cambridge-2027",
        opportunityType: "scholarship",
        title: "Gates Cambridge Scholarship",
        providerName: "Gates Cambridge Trust",
        summary: "Full-cost postgraduate funding at Cambridge.",
        eligibleRegions: ["International"],
        deadlineType: "fixed",
        deadlineAt: "2026-12-09T23:59:59.000Z",
        effectiveStatus: "closing_soon",
        status: "published",
      },
      {
        id: "opp_2",
        slug: "climate-innovation-fellowship",
        opportunityType: "fellowship",
        title: "Climate Policy Innovation Fellowship",
        providerName: "Global Climate Desk",
        summary: "12-month fellowship for early-career policy researchers.",
        eligibleRegions: ["Africa", "Europe"],
        fundingType: "stipend",
        location: null,
        deadlineType: "rolling",
        deadlineAt: null,
        effectiveStatus: "open",
        status: "published",
      },
    ],
    categories: [],
  };

  const provider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input, init) => {
      requestedUrls.push(String(input));
      requestedCredentials.push(init?.credentials);
      return jsonEnvelope(backendPayload);
    },
  });

  const homepage = await provider.getHomepageData();

  assert.deepEqual(requestedUrls, ["http://localhost:4000/api/v1/homepage"]);
  assert.deepEqual(requestedCredentials, ["include"]);

  // Featured article mapping
  assert.ok(homepage.featuredArticle);
  assert.equal(homepage.featuredArticle.slug, "nigerian-grid-reform-2026");
  assert.equal(
    homepage.featuredArticle.excerpt,
    "An examination of regional grid decentralisation and mini-grid policy."
  );
  assert.equal(homepage.featuredArticle.category, "Energy");
  assert.equal(homepage.featuredArticle.author.name, "Amaka Okafor");
  assert.equal(homepage.featuredArticle.author.role, "Senior Energy Correspondent");
  assert.equal(homepage.featuredArticle.readingTime, "7 min read");
  assert.equal(homepage.featuredArticle.publishedAt, "November 28, 2026");
  assert.equal(homepage.featuredArticle.region, "Nigeria");
  assert.deepEqual(homepage.featuredArticle.placements, ["hero", "latest"]);
  assert.equal(homepage.featuredArticle.image, "https://cdn.example.com/grid.jpg");

  // Trending / fallback optional fields
  assert.equal(homepage.latestStories.length, 1);
  assert.equal(homepage.latestStories[0].contentType, "article");
  assert.equal(homepage.latestStories[0].category, "Editorial");
  assert.equal(homepage.latestStories[0].author.name, "Quill Editorial Desk");
  assert.equal(homepage.latestStories[0].region, "International");
  assert.equal(homepage.latestStories[0].image, undefined);

  // News & guides
  assert.equal(homepage.newsArticles.length, 1);
  assert.equal(homepage.newsArticles[0].contentType, "news");
  assert.equal(homepage.guidesArticles.length, 1);
  assert.equal(homepage.guidesArticles[0].contentType, "guide");

  // Opportunities deduplicated & formatted
  assert.equal(homepage.openOpportunities.length, 2);
  assert.equal(homepage.openOpportunities[0].type, "Scholarship");
  assert.equal(homepage.openOpportunities[0].status, "closing-soon");
  assert.equal(homepage.openOpportunities[0].deadline, "December 9, 2026");
  assert.equal(homepage.openOpportunities[0].funding, "Fully funded");

  assert.equal(homepage.openOpportunities[1].type, "Fellowship");
  assert.equal(homepage.openOpportunities[1].status, "open");
  assert.equal(homepage.openOpportunities[1].deadline, "Rolling");
  assert.equal(homepage.openOpportunities[1].location, "Africa");
});

test("empty homepage sections map cleanly without crashing or fabricating items", () => {
  const mapped = mapBackendHomepageToFrontend({
    featuredArticle: null,
    latestNews: [],
    featuredGuides: [],
    trendingArticles: [],
    closingSoonOpportunities: [],
    featuredOpportunities: [],
  });

  assert.equal(mapped.featuredArticle, null);
  assert.deepEqual(mapped.latestStories, []);
  assert.deepEqual(mapped.openOpportunities, []);
  assert.deepEqual(mapped.newsArticles, []);
  assert.deepEqual(mapped.guidesArticles, []);
});

test("invalid homepage payloads, network failures, and 500s fail explicitly without falling back to mock", async () => {
  let mockCalled = false;
  const spyMockProvider: ContentProvider = {
    name: "mock",
    async getHomepageData() {
      mockCalled = true;
      return {
        featuredArticle: null,
        latestStories: [],
        openOpportunities: [],
        newsArticles: [],
        guidesArticles: [],
      };
    },
    async getDiscoverData() {
      return {
        articles: [],
        opportunities: [],
      };
    },
    async getArticles() {
      return [];
    },
    async getArticleBySlug() {
      return null;
    },
    async getArticleWithRelated() {
      return null;
    },
    async getFeaturedArticle() {
      return null;
    },
    async getRelatedArticles() {
      return [];
    },
    async getNews() {
      return [];
    },
    async getGuides() {
      return [];
    },
    async getOpportunities() {
      return [];
    },
    async getOpportunityBySlug() {
      return null;
    },
    async search() {
      return {
        articles: [],
        opportunities: [],
        totalArticles: 0,
        totalOpportunities: 0,
      };
    },
    async getCategories() {
      return [];
    },
    async getTags() {
      return [];
    },
    async getTaxonomy() {
      return { categories: [], tags: [], authors: [] };
    },
    async submitContactMessage() {
      return { id: "mock_1", message: "ok", isMockPreview: true };
    },
    async subscribeNewsletter() {
      return {
        accepted: true,
        status: "pending_verification",
        emailDeliveryConfigured: false,
        message: "ok",
        isMockPreview: true,
      };
    },
  };

  // Unexpected shape -> INVALID_RESPONSE
  const malformedProvider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () => jsonEnvelope({ featuredArticle: null }),
  });
  const selectedMalformed = selectContentProvider({
    dataSource: "api",
    apiUrl: "http://localhost:4000",
    mockProvider: spyMockProvider,
    apiProvider: malformedProvider,
  });
  await assert.rejects(
    () => selectedMalformed.getHomepageData(),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );

  // Server 500 -> INTERNAL_ERROR, zero mock fallback
  const errorProvider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: "INTERNAL_ERROR", message: "DB unavailable" },
        }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      ),
  });
  await assert.rejects(
    () => errorProvider.getHomepageData(),
    (err: unknown) =>
      isApiError(err) && err.code === "INTERNAL_ERROR" && err.status === 500
  );

  // Network error -> NETWORK_ERROR, zero mock fallback
  const offlineProvider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () => {
      throw new TypeError("fetch failed");
    },
  });
  await assert.rejects(
    () => offlineProvider.getHomepageData(),
    (err: unknown) => isApiError(err) && err.code === "NETWORK_ERROR"
  );

  assert.equal(mockCalled, false);

  // Safe error sanitizer never exposes internal URLs or messages
  const safeMsg = toSafeHomepageErrorMessage({
    code: "NETWORK_ERROR",
    message: "Failed connecting to postgresql://internal:secret@db",
  });
  assert.equal(safeMsg.includes("secret"), false);
  assert.equal(safeMsg.includes("postgresql"), false);
});

test("mock mode remains selectable and untouched alongside live homepage support", async () => {
  const api = createApiContentProvider({ baseUrl: "http://localhost:4000" });
  let mockCalled = false;
  const mockStub = {
    name: "mock",
    async getHomepageData() {
      mockCalled = true;
      return {
        featuredArticle: null,
        latestStories: [],
        openOpportunities: [],
        newsArticles: [],
        guidesArticles: [],
      };
    },
  } as unknown as ContentProvider;

  const selected = selectContentProvider({
    dataSource: "mock",
    apiUrl: undefined,
    mockProvider: mockStub,
    apiProvider: api,
  });
  await selected.getHomepageData();
  assert.equal(mockCalled, true);
});
