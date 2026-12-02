import test from "node:test";
import assert from "node:assert/strict";

import { isApiError } from "../src/lib/api/errors.ts";
import {
  mapBackendNewsResponseToFrontend,
  toSafeNewsErrorMessage,
} from "../src/lib/api/news-mapper.ts";
import { createApiContentProvider } from "../src/services/providers/apiProvider.ts";
import { selectContentProvider } from "../src/services/providers/selector.ts";
import type { ContentProvider } from "../src/services/providers/types.ts";

function jsonEnvelope(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ ok: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("apiContentProvider.getNews calls /api/v1/news with params, maps items, and filters non-news entries", async () => {
  const requestedUrls: string[] = [];
  const requestedCredentials: Array<RequestCredentials | undefined> = [];

  const backendNewsPayload = {
    items: [
      {
        id: "cnt_news_1",
        slug: "lagos-port-rail-link",
        contentType: "news",
        title: "Cargo Rail Link Opens Terminal Access in Lagos",
        summary: "Freight rail throughput expands with new port spur.",
        bodyMarkdown: "Lead paragraph.\n\nSecond paragraph.",
        coverImageUrl: "https://cdn.example.com/rail.jpg",
        coverImageAlt: "Freight rail cars at terminal",
        category: { id: "cat_1", name: "Infrastructure", slug: "infrastructure" },
        author: {
          id: "aut_1",
          name: "Tunde Bakare",
          slug: "tunde-bakare",
          roleTitle: "Transport Reporter",
        },
        topics: ["rail", "logistics"],
        region: "Nigeria",
        placements: ["homepage_news"],
        readingTimeMinutes: 4,
        publishedAt: "2026-11-30T09:00:00.000Z",
      },
      {
        id: "cnt_news_2",
        slug: "cern-detector-upgrade",
        contentType: "news",
        title: "European Collider Completes Sensor Upgrade",
        summary: "New silicon tracker enters commissioning phase.",
        bodyMarkdown: "Body text.",
        coverImageUrl: null,
        coverImageAlt: null,
        category: null,
        author: null,
        topics: [],
        region: "International",
        placements: [],
        readingTimeMinutes: 3,
        publishedAt: "2026-11-29T12:00:00.000Z",
      },
      {
        // Should be strictly excluded even if an unexpected non-news item appears
        id: "cnt_article_1",
        slug: "longform-essay-leaked",
        contentType: "article",
        title: "Ordinary Article Should Not Appear In News",
        summary: "Essay summary.",
        bodyMarkdown: "Essay body.",
        publishedAt: "2026-11-28T12:00:00.000Z",
      },
    ],
    pagination: {
      page: 1,
      pageSize: 50,
      total: 3,
      totalPages: 1,
    },
  };

  const provider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input, init) => {
      requestedUrls.push(String(input));
      requestedCredentials.push(init?.credentials);
      return jsonEnvelope(backendNewsPayload);
    },
  });

  const defaultNews = await provider.getNews();
  assert.equal(requestedUrls[0], "http://localhost:4000/api/v1/news?pageSize=50");
  assert.equal(requestedCredentials[0], "include");
  assert.equal(defaultNews.length, 2);

  assert.equal(defaultNews[0].slug, "lagos-port-rail-link");
  assert.equal(
    defaultNews[0].excerpt,
    "Freight rail throughput expands with new port spur."
  );
  assert.equal(defaultNews[0].contentType, "news");
  assert.equal(defaultNews[0].category, "Infrastructure");
  assert.equal(defaultNews[0].region, "Nigeria");
  assert.equal(defaultNews[0].author.name, "Tunde Bakare");
  assert.equal(defaultNews[0].author.role, "Transport Reporter");
  assert.equal(defaultNews[0].readingTime, "4 min read");
  assert.equal(defaultNews[0].publishedAt, "November 30, 2026");
  assert.equal(defaultNews[0].image, "https://cdn.example.com/rail.jpg");
  assert.deepEqual(defaultNews[0].placements, ["news-feed"]);

  assert.equal(defaultNews[1].slug, "cern-detector-upgrade");
  assert.equal(defaultNews[1].category, "Editorial");
  assert.equal(defaultNews[1].author.name, "Quill Editorial Desk");
  assert.equal(defaultNews[1].region, "International");
  assert.equal(defaultNews[1].image, undefined);

  // Filtered and paginated query parameters pass cleanly through query builder
  await provider.getNews({
    region: "Nigeria",
    category: "infrastructure",
    page: 2,
    limit: 12,
  });
  assert.equal(
    requestedUrls[1],
    "http://localhost:4000/api/v1/news?region=Nigeria&category=infrastructure&page=2&pageSize=12"
  );

  // Limit clamping prevents exceeding backend MAX_PAGE_SIZE (50)
  await provider.getNews({ limit: 200 });
  assert.equal(requestedUrls[2], "http://localhost:4000/api/v1/news?pageSize=50");
});

test("empty news collections and invalid payloads are handled properly", async () => {
  const empty = mapBackendNewsResponseToFrontend({
    items: [],
    pagination: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
  });
  assert.deepEqual(empty.items, []);
  assert.equal(empty.pagination.total, 0);

  // Missing pagination metadata
  assert.throws(
    () => mapBackendNewsResponseToFrontend({ items: [] }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );

  // Invalid pagination bounds
  assert.throws(
    () =>
      mapBackendNewsResponseToFrontend({
        items: [],
        pagination: { page: 0, pageSize: 24, total: 0, totalPages: 0 },
      }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );

  // Non-array items
  assert.throws(
    () =>
      mapBackendNewsResponseToFrontend({
        items: "invalid",
        pagination: { page: 1, pageSize: 24, total: 0, totalPages: 0 },
      }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );
});

test("news API failures propagate cleanly without silently falling back to mock data", async () => {
  let mockCalled = false;
  const spyMock = {
    name: "mock",
    async getNews() {
      mockCalled = true;
      return [];
    },
  } as unknown as ContentProvider;

  const serverErrProvider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: "INTERNAL_ERROR", message: "Database timeout" },
        }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      ),
  });

  const selected = selectContentProvider({
    dataSource: "api",
    apiUrl: "http://localhost:4000",
    mockProvider: spyMock,
    apiProvider: serverErrProvider,
  });

  await assert.rejects(
    () => selected.getNews(),
    (err: unknown) =>
      isApiError(err) && err.code === "INTERNAL_ERROR" && err.status === 500
  );

  const networkErrProvider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () => {
      throw new TypeError("fetch failed");
    },
  });

  await assert.rejects(
    () => networkErrProvider.getNews(),
    (err: unknown) => isApiError(err) && err.code === "NETWORK_ERROR"
  );

  assert.equal(mockCalled, false);

  const safeMsg = toSafeNewsErrorMessage({
    code: "TIMEOUT_ERROR",
    message: "Timed out hitting http://internal-host:4000/api/v1/news",
  });
  assert.equal(safeMsg.includes("internal-host"), false);
});

test("mock mode continues serving mock news provider independently", async () => {
  let mockCalled = false;
  const mockStub = {
    name: "mock",
    async getNews() {
      mockCalled = true;
      return [];
    },
  } as unknown as ContentProvider;

  const selected = selectContentProvider({
    dataSource: "mock",
    apiUrl: undefined,
    mockProvider: mockStub,
    apiProvider: createApiContentProvider({ baseUrl: "http://localhost:4000" }),
  });

  await selected.getNews();
  assert.equal(mockCalled, true);
});
