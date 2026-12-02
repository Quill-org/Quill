import test from "node:test";
import assert from "node:assert/strict";

import {
  mapBackendDiscoverToFrontend,
  toSafeDiscoverErrorMessage,
} from "../src/lib/api/discover-mapper.ts";
import { isApiError } from "../src/lib/api/errors.ts";
import { createApiContentProvider } from "../src/services/providers/apiProvider.ts";
import { selectContentProvider } from "../src/services/providers/selector.ts";
import type { ContentProvider } from "../src/services/providers/types.ts";

function jsonEnvelope(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ ok: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("apiContentProvider.getDiscoverData calls /api/v1/articles and /api/v1/opportunities and maps all supported types", async () => {
  const requestedUrls: string[] = [];
  const requestedCredentials: Array<RequestCredentials | undefined> = [];

  const backendArticlesPayload = {
    items: [
      {
        id: "cnt_1",
        slug: "grid-transition-feature",
        contentType: "article",
        title: "Regional Grid Modernization Report",
        summary: "Deep-dive policy feature.",
        category: { name: "Energy" },
        author: { name: "Ngozi Adeyemi", roleTitle: "Energy Editor" },
        coverImageUrl: "https://cdn.example.com/grid.jpg",
        readingTimeMinutes: 9,
        publishedAt: "2026-11-28T10:00:00.000Z",
      },
      {
        id: "cnt_2",
        slug: "lagos-port-dispatch",
        contentType: "news",
        title: "Lagos Cargo Spur Opens",
        summary: "Freight news update.",
        category: { name: "Infrastructure" },
        author: null,
        region: "Nigeria",
        readingTimeMinutes: 3,
        publishedAt: "2026-11-27T10:00:00.000Z",
      },
      {
        id: "cnt_3",
        slug: "grant-proposal-handbook",
        contentType: "guide",
        title: "Research Grant Budgeting Handbook",
        summary: "Practical reference guide.",
        category: { name: "Guides" },
        readingTimeMinutes: 12,
        publishedAt: "2026-11-25T10:00:00.000Z",
      },
      {
        id: "cnt_4",
        slug: "open-science-benchmarks",
        contentType: "discover",
        title: "Open Science Data Repositories Index",
        summary: "Curated discovery brief.",
        category: null,
        readingTimeMinutes: 5,
        publishedAt: "2026-11-24T10:00:00.000Z",
      },
    ],
    pagination: { page: 1, pageSize: 50, total: 4, totalPages: 1 },
  };

  const backendOpportunitiesPayload = {
    items: [
      {
        id: "opp_1",
        slug: "chevening-fellowship-2027",
        opportunityType: "fellowship",
        title: "Policy Leadership Fellowship",
        providerName: "Global Policy Institute",
        summary: "10-month fellowship program.",
        eligibleRegions: ["Global"],
        deadlineType: "fixed",
        deadlineAt: "2027-01-15T23:59:59.000Z",
        effectiveStatus: "open",
        status: "published",
      },
      {
        id: "opp_2",
        slug: "climate-grant-2027",
        opportunityType: "grant",
        title: "Clean Energy Seed Grant",
        providerName: "Green Lab",
        summary: "Seed funding for applied energy teams.",
        eligibleRegions: ["Africa"],
        deadlineType: "rolling",
        deadlineAt: null,
        effectiveStatus: "closing_soon",
        status: "published",
      },
      {
        // Closed entries must be excluded from Open Opportunities Index
        id: "opp_closed",
        slug: "expired-internship-2025",
        opportunityType: "internship",
        title: "Expired Research Internship",
        providerName: "Archive Org",
        summary: "Closed internship.",
        effectiveStatus: "closed",
        status: "closed",
      },
    ],
    pagination: { page: 1, pageSize: 50, total: 3, totalPages: 1 },
  };

  const provider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input, init) => {
      const url = String(input);
      requestedUrls.push(url);
      requestedCredentials.push(init?.credentials);
      if (url.includes("/api/v1/articles")) {
        return jsonEnvelope(backendArticlesPayload);
      }
      return jsonEnvelope(backendOpportunitiesPayload);
    },
  });

  const data = await provider.getDiscoverData();

  assert.equal(
    requestedUrls[0],
    "http://localhost:4000/api/v1/articles?pageSize=50"
  );
  assert.equal(
    requestedUrls[1],
    "http://localhost:4000/api/v1/opportunities?availability=open&pageSize=50"
  );
  assert.deepEqual(requestedCredentials, ["include", "include"]);

  // Maps article, news, guide, and discover safely into frontend Article[]
  assert.equal(data.articles.length, 4);
  assert.equal(data.articles[0].contentType, "article");
  assert.equal(data.articles[1].contentType, "news");
  assert.equal(data.articles[2].contentType, "guide");
  assert.equal(data.articles[3].contentType, "article");
  assert.equal(data.articles[3].category, "Editorial");

  // Maps open & closing_soon opportunities and excludes closed items
  assert.equal(data.opportunities.length, 2);
  assert.equal(data.opportunities[0].type, "Fellowship");
  assert.equal(data.opportunities[0].status, "open");
  assert.equal(data.opportunities[0].deadline, "January 15, 2027");
  assert.equal(data.opportunities[1].type, "Grant");
  assert.equal(data.opportunities[1].status, "closing-soon");
  assert.equal(data.opportunities[1].deadline, "Rolling");
});

test("empty Discover collections and malformed payloads are handled properly", () => {
  const empty = mapBackendDiscoverToFrontend(
    {
      items: [],
      pagination: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
    },
    {
      items: [],
      pagination: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
    }
  );
  assert.deepEqual(empty.articles, []);
  assert.deepEqual(empty.opportunities, []);

  // Rejects unknown contentType
  assert.throws(
    () =>
      mapBackendDiscoverToFrontend(
        {
          items: [
            { slug: "bad-type", title: "Bad", contentType: "podcast" },
          ],
          pagination: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
        },
        {
          items: [],
          pagination: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
        }
      ),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );

  // Rejects malformed opportunities payload
  assert.throws(
    () =>
      mapBackendDiscoverToFrontend(
        {
          items: [],
          pagination: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
        },
        {
          items: [{ slug: "missing-title" }],
          pagination: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
        }
      ),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );
});

test("Discover API failures propagate without mock fallback", async () => {
  let mockCalled = false;
  const spyMock = {
    name: "mock",
    async getDiscoverData() {
      mockCalled = true;
      return { articles: [], opportunities: [] };
    },
  } as unknown as ContentProvider;

  const partialFailureProvider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input) => {
      if (String(input).includes("/api/v1/articles")) {
        return jsonEnvelope({
          items: [],
          pagination: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
        });
      }
      return new Response(
        JSON.stringify({
          ok: false,
          error: { code: "INTERNAL_ERROR", message: "Opportunities query failed" },
        }),
        { status: 500, headers: { "Content-Type": "application/json" } }
      );
    },
  });

  const selected = selectContentProvider({
    dataSource: "api",
    apiUrl: "http://localhost:4000",
    mockProvider: spyMock,
    apiProvider: partialFailureProvider,
  });

  await assert.rejects(
    () => selected.getDiscoverData(),
    (err: unknown) =>
      isApiError(err) && err.code === "INTERNAL_ERROR" && err.status === 500
  );
  assert.equal(mockCalled, false);

  const safeMsg = toSafeDiscoverErrorMessage({
    code: "NETWORK_ERROR",
    message: "Failed connecting to http://internal:4000/api/v1/articles",
  });
  assert.equal(safeMsg.includes("internal:4000"), false);
});

test("mock mode continues serving mock Discover data independently", async () => {
  let mockCalled = false;
  const mockStub = {
    name: "mock",
    async getDiscoverData() {
      mockCalled = true;
      return { articles: [], opportunities: [] };
    },
  } as unknown as ContentProvider;

  const selected = selectContentProvider({
    dataSource: "mock",
    apiUrl: undefined,
    mockProvider: mockStub,
    apiProvider: createApiContentProvider({ baseUrl: "http://localhost:4000" }),
  });

  await selected.getDiscoverData();
  assert.equal(mockCalled, true);
});
