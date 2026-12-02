import test from "node:test";
import assert from "node:assert/strict";

import { isApiError } from "../src/lib/api/errors.ts";
import {
  mapBackendGuidesResponseToFrontend,
  toSafeGuidesErrorMessage,
} from "../src/lib/api/guides-mapper.ts";
import { createApiContentProvider } from "../src/services/providers/apiProvider.ts";
import { selectContentProvider } from "../src/services/providers/selector.ts";
import type { ContentProvider } from "../src/services/providers/types.ts";

function jsonEnvelope(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ ok: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("apiContentProvider.getGuides calls /api/v1/guides, clamps pageSize, maps guides, and filters non-guide entries", async () => {
  const requestedUrls: string[] = [];
  const requestedCredentials: Array<RequestCredentials | undefined> = [];

  const backendGuidesPayload = {
    items: [
      {
        id: "cnt_guide_1",
        slug: "academic-cv-field-manual",
        contentType: "guide",
        title: "Structuring an Academic CV for Fellowship Applications",
        summary: "Practical formatting standards for research committees.",
        bodyMarkdown: "## Section 1\n\nDetailed guidance.",
        coverImageUrl: "https://cdn.example.com/cv-guide.jpg",
        coverImageAlt: "Review desk notes",
        category: { id: "cat_1", name: "Applications", slug: "applications" },
        author: {
          id: "aut_1",
          name: "Chidi Nwosu",
          slug: "chidi-nwosu",
          roleTitle: "Fellowships Editor",
        },
        topics: ["cv", "fellowships"],
        region: "Global",
        placements: ["homepage_guides"],
        readingTimeMinutes: 11,
        publishedAt: "2026-11-22T10:00:00.000Z",
      },
      {
        id: "cnt_guide_2",
        slug: "research-ethics-checklist",
        contentType: "guide",
        title: "Institutional Review Board Preparation Checklist",
        summary: null,
        bodyMarkdown: "Body text.",
        coverImageUrl: null,
        coverImageAlt: null,
        category: null,
        author: null,
        topics: [],
        region: null,
        placements: [],
        readingTimeMinutes: 6,
        publishedAt: "2026-11-18T12:00:00.000Z",
      },
      {
        // Should be strictly excluded even if an unexpected non-guide entry appears
        id: "cnt_news_1",
        slug: "daily-brief-leaked",
        contentType: "news",
        title: "Daily News Should Not Leak Into Guides",
        summary: "News summary.",
        bodyMarkdown: "News body.",
        publishedAt: "2026-11-17T12:00:00.000Z",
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
      return jsonEnvelope(backendGuidesPayload);
    },
  });

  const guides = await provider.getGuides();
  assert.equal(
    requestedUrls[0],
    "http://localhost:4000/api/v1/guides?pageSize=50"
  );
  assert.equal(requestedCredentials[0], "include");
  assert.equal(guides.length, 2);

  assert.equal(guides[0].slug, "academic-cv-field-manual");
  assert.equal(guides[0].contentType, "guide");
  assert.equal(
    guides[0].excerpt,
    "Practical formatting standards for research committees."
  );
  assert.equal(guides[0].category, "Applications");
  assert.equal(guides[0].author.name, "Chidi Nwosu");
  assert.equal(guides[0].author.role, "Fellowships Editor");
  assert.equal(guides[0].image, "https://cdn.example.com/cv-guide.jpg");
  assert.equal(guides[0].publishedAt, "November 22, 2026");
  assert.equal(guides[0].readingTime, "11 min read");
  assert.deepEqual(guides[0].placements, ["guides-index"]);

  // Optional fields fallback safely
  assert.equal(guides[1].slug, "research-ethics-checklist");
  assert.equal(guides[1].excerpt, "");
  assert.equal(guides[1].category, "Editorial");
  assert.equal(guides[1].author.name, "Quill Editorial Desk");
  assert.equal(guides[1].image, undefined);
  assert.equal(guides[1].readingTime, "6 min read");

  // Explicit limit passes cleanly and clamps to backend max 50 / min 1
  await provider.getGuides(12);
  assert.equal(
    requestedUrls[1],
    "http://localhost:4000/api/v1/guides?pageSize=12"
  );

  await provider.getGuides(250);
  assert.equal(
    requestedUrls[2],
    "http://localhost:4000/api/v1/guides?pageSize=50"
  );

  await provider.getGuides(0);
  assert.equal(
    requestedUrls[3],
    "http://localhost:4000/api/v1/guides?pageSize=1"
  );
});

test("empty guides collections and invalid/incomplete responses are handled cleanly", () => {
  const empty = mapBackendGuidesResponseToFrontend({
    items: [],
    pagination: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
  });
  assert.deepEqual(empty.items, []);
  assert.equal(empty.pagination.total, 0);

  // Missing pagination
  assert.throws(
    () => mapBackendGuidesResponseToFrontend({ items: [] }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );

  // Incomplete item missing title
  assert.throws(
    () =>
      mapBackendGuidesResponseToFrontend({
        items: [{ slug: "missing-title", contentType: "guide" }],
        pagination: { page: 1, pageSize: 24, total: 1, totalPages: 1 },
      }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );

  // Invalid items type
  assert.throws(
    () =>
      mapBackendGuidesResponseToFrontend({
        items: null,
        pagination: { page: 1, pageSize: 24, total: 0, totalPages: 0 },
      }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );
});

test("guides API errors propagate cleanly without falling back to mock data", async () => {
  let mockCalled = false;
  const spyMock = {
    name: "mock",
    async getGuides() {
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
          error: { code: "INTERNAL_ERROR", message: "Query failed" },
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
    () => selected.getGuides(),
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
    () => networkErrProvider.getGuides(),
    (err: unknown) => isApiError(err) && err.code === "NETWORK_ERROR"
  );

  assert.equal(mockCalled, false);

  const safeMsg = toSafeGuidesErrorMessage({
    code: "NETWORK_ERROR",
    message: "Failed connecting to http://internal:4000/api/v1/guides",
  });
  assert.equal(safeMsg.includes("internal:4000"), false);
});

test("mock mode continues serving mock guides independently", async () => {
  let mockCalled = false;
  const mockStub = {
    name: "mock",
    async getGuides() {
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

  await selected.getGuides();
  assert.equal(mockCalled, true);
});
