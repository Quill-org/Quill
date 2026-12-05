import test from "node:test";
import assert from "node:assert/strict";

import { isApiError } from "../src/lib/api/errors.ts";
import {
  mapBackendSearchResponseToFrontend,
  toSafeSearchErrorMessage,
} from "../src/lib/api/search-mapper.ts";
import {
  mapBackendCategoriesToFrontend,
  mapBackendTagsToFrontend,
  mapBackendTaxonomyToFrontend,
} from "../src/lib/api/taxonomy-mapper.ts";
import { createApiContentProvider } from "../src/services/providers/apiProvider.ts";
import { selectContentProvider } from "../src/services/providers/selector.ts";
import type { ContentProvider } from "../src/services/providers/types.ts";

function jsonEnvelope(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ ok: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("apiContentProvider.search skips short queries and retrieves/maps /api/v1/search with encoded params", async () => {
  const requestedUrls: string[] = [];

  const backendSearchPayload = {
    query: "climate policy",
    articles: [
      {
        id: "cnt_1",
        slug: "africa-climate-finance",
        contentType: "article",
        title: "Africa Climate Adaptation Financing Report",
        summary: "Examining blended finance instruments.",
        category: { name: "Climate" },
        author: { name: "Sadiq Bello", roleTitle: "Climate Editor" },
        region: "Nigeria",
        readingTimeMinutes: 6,
        publishedAt: "2026-11-29T10:00:00.000Z",
      },
      {
        id: "cnt_2",
        slug: "second-climate-brief",
        contentType: "news",
        title: "Second Brief",
        summary: "Second summary.",
        publishedAt: "2026-11-28T10:00:00.000Z",
      },
    ],
    opportunities: [
      {
        id: "opp_1",
        slug: "climate-fellowship-2027",
        opportunityType: "fellowship",
        title: "Climate Innovation Fellowship",
        providerName: "Green Policy Trust",
        summary: "Support for climate adaptation researchers.",
        deadlineType: "fixed",
        deadlineAt: "2027-02-10T00:00:00.000Z",
        effectiveStatus: "open",
        status: "published",
      },
    ],
    totalCount: 14,
    limit: 12,
    hasMore: true,
  };

  const provider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input) => {
      requestedUrls.push(String(input));
      return jsonEnvelope(backendSearchPayload);
    },
  });

  // Empty & 1-character queries must NOT trigger network calls
  const emptyQueryRes = await provider.search({ query: "   " });
  assert.deepEqual(emptyQueryRes, {
    articles: [],
    opportunities: [],
    totalArticles: 0,
    totalOpportunities: 0,
    totalCount: 0,
    hasMore: false,
  });

  const singleCharRes = await provider.search({ query: "a" });
  assert.equal(singleCharRes.articles.length, 0);
  assert.equal(requestedUrls.length, 0);

  // Valid query sends encoded query + supported params cleanly and slices display limits
  const results = await provider.search({
    query: "climate policy & aid",
    type: "all",
    category: "climate",
    region: "Nigeria",
    availability: "open",
    limit: 12,
    articleLimit: 1,
    opportunityLimit: 4,
  });

  assert.equal(
    requestedUrls[0],
    "http://localhost:4000/api/v1/search?q=climate+policy+%26+aid&type=all&category=climate&region=Nigeria&availability=open&limit=12"
  );
  assert.equal(results.articles.length, 1);
  assert.equal(results.articles[0].slug, "africa-climate-finance");
  assert.equal(results.opportunities.length, 1);
  assert.equal(results.opportunities[0].slug, "climate-fellowship-2027");
  assert.equal(results.totalArticles, 2);
  assert.equal(results.totalOpportunities, 1);
  assert.equal(results.totalCount, 14);
  assert.equal(results.hasMore, true);

  // Limit clamping to backend MAX_SEARCH_LIMIT (24)
  await provider.search({ query: "climate", limit: 100 });
  assert.equal(
    requestedUrls[1],
    "http://localhost:4000/api/v1/search?q=climate&limit=24"
  );
});

test("invalid search responses and backend errors propagate without mock fallback", async () => {
  assert.throws(
    () => mapBackendSearchResponseToFrontend({ articles: [] }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );
  assert.throws(
    () =>
      mapBackendSearchResponseToFrontend({
        query: "ok",
        articles: "bad",
        opportunities: [],
        totalCount: 0,
      }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );

  let mockCalled = false;
  const spyMock = {
    name: "mock",
    async search() {
      mockCalled = true;
      return {
        articles: [],
        opportunities: [],
        totalArticles: 0,
        totalOpportunities: 0,
      };
    },
  } as unknown as ContentProvider;

  const rateLimitedProvider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: "RATE_LIMITED", message: "Too many search requests." },
        }),
        { status: 429, headers: { "Content-Type": "application/json" } }
      ),
  });

  const selected = selectContentProvider({
    dataSource: "api",
    apiUrl: "http://localhost:4000",
    mockProvider: spyMock,
    apiProvider: rateLimitedProvider,
  });

  await assert.rejects(
    () => selected.search({ query: "scholarships" }),
    (err: unknown) =>
      isApiError(err) && err.code === "RATE_LIMITED" && err.status === 429
  );
  assert.equal(mockCalled, false);

  const safeMsg = toSafeSearchErrorMessage({
    code: "NETWORK_ERROR",
    message: "Failed hitting http://internal:4000/api/v1/search",
  });
  assert.equal(safeMsg.includes("internal:4000"), false);
});

test("taxonomy endpoints retrieve, validate, and map categories, tags, and authors", async () => {
  const requestedUrls: string[] = [];

  const provider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes("kind=categories")) {
        return jsonEnvelope([
          {
            id: "cat_1",
            name: "Energy",
            slug: "energy",
            description: "Power and infrastructure",
            sectionScope: "news",
          },
        ]);
      }
      if (url.includes("kind=tags")) {
        return jsonEnvelope([
          { id: "tag_1", name: "West Africa", slug: "west-africa" },
        ]);
      }
      return jsonEnvelope({
        categories: [
          {
            id: "cat_1",
            name: "Energy",
            slug: "energy",
            description: null,
            sectionScope: "news",
          },
        ],
        tags: [{ id: "tag_1", name: "West Africa", slug: "west-africa" }],
        authors: [
          {
            id: "aut_1",
            name: "Ngozi Adeyemi",
            slug: "ngozi-adeyemi",
            roleTitle: "Editor",
            bio: null,
            avatarUrl: null,
          },
        ],
      });
    },
  });

  const categories = await provider.getCategories("news");
  assert.equal(
    requestedUrls[0],
    "http://localhost:4000/api/v1/taxonomy?kind=categories&sectionScope=news"
  );
  assert.equal(categories.length, 1);
  assert.equal(categories[0].slug, "energy");

  const tags = await provider.getTags();
  assert.equal(
    requestedUrls[1],
    "http://localhost:4000/api/v1/taxonomy?kind=tags"
  );
  assert.equal(tags[0].slug, "west-africa");

  const fullTaxonomy = await provider.getTaxonomy({
    sectionScope: "all",
    limit: 50,
  });
  assert.equal(
    requestedUrls[2],
    "http://localhost:4000/api/v1/taxonomy?kind=all&sectionScope=all&limit=50"
  );
  assert.equal(fullTaxonomy.authors[0].name, "Ngozi Adeyemi");

  // Empty & invalid taxonomy payloads
  assert.deepEqual(mapBackendCategoriesToFrontend([]), []);
  assert.deepEqual(mapBackendTagsToFrontend([]), []);
  assert.deepEqual(
    mapBackendTaxonomyToFrontend({ categories: [], tags: [], authors: [] }),
    { categories: [], tags: [], authors: [] }
  );

  assert.throws(
    () => mapBackendCategoriesToFrontend([{ id: "1" }]),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );
  assert.throws(
    () => mapBackendTagsToFrontend("bad"),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );
  assert.throws(
    () => mapBackendTaxonomyToFrontend({ categories: [] }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );
});

test("mock mode continues serving search and taxonomy independently", async () => {
  const mockCalled: string[] = [];
  const mockStub = {
    name: "mock",
    async search() {
      mockCalled.push("search");
      return {
        articles: [],
        opportunities: [],
        totalArticles: 0,
        totalOpportunities: 0,
      };
    },
    async getCategories() {
      mockCalled.push("getCategories");
      return [];
    },
    async getTags() {
      mockCalled.push("getTags");
      return [];
    },
    async getTaxonomy() {
      mockCalled.push("getTaxonomy");
      return { categories: [], tags: [], authors: [] };
    },
  } as unknown as ContentProvider;

  const selected = selectContentProvider({
    dataSource: "mock",
    apiUrl: undefined,
    mockProvider: mockStub,
    apiProvider: createApiContentProvider({ baseUrl: "http://localhost:4000" }),
  });

  await selected.search({ query: "" });
  await selected.getCategories();
  await selected.getTags();
  await selected.getTaxonomy();
  assert.deepEqual(mockCalled, [
    "search",
    "getCategories",
    "getTags",
    "getTaxonomy",
  ]);
});
