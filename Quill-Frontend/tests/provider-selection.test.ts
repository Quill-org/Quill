import test from "node:test";
import assert from "node:assert/strict";

import { isApiError } from "../src/lib/api/errors.ts";
import { parseQuillDataSource } from "../src/lib/env.ts";
import {
  apiContentProvider,
  createApiContentProvider,
  isPendingApiCapabilityError,
  PendingApiCapabilityError,
} from "../src/services/providers/apiProvider.ts";
import {
  resolveConfiguredDataSource,
  selectContentProvider,
} from "../src/services/providers/selector.ts";
import type { ContentProvider } from "../src/services/providers/types.ts";
import type { Article } from "../src/types/content.ts";

function createSpyMockProvider(): ContentProvider & { calledMethods: string[] } {
  const calledMethods: string[] = [];
  const sampleArticle: Article = {
    slug: "mock-article",
    title: "Mock Article",
    excerpt: "Mock excerpt",
    contentType: "article",
    placements: ["hero"],
    category: "Policy",
    topics: ["governance"],
    publishedAt: "2026-12-01",
    readingTime: "3 min read",
    author: { name: "Mock Editor", role: "Editor" },
    body: ["Mock paragraph"],
  };

  return {
    name: "mock",
    calledMethods,
    async getHomepageData() {
      calledMethods.push("getHomepageData");
      return {
        featuredArticle: sampleArticle,
        latestStories: [],
        openOpportunities: [],
        newsArticles: [],
        guidesArticles: [],
      };
    },
    async getDiscoverData() {
      calledMethods.push("getDiscoverData");
      return {
        articles: [sampleArticle],
        opportunities: [],
      };
    },
    async getArticles() {
      calledMethods.push("getArticles");
      return [sampleArticle];
    },
    async getArticleBySlug() {
      calledMethods.push("getArticleBySlug");
      return sampleArticle;
    },
    async getArticleWithRelated() {
      calledMethods.push("getArticleWithRelated");
      return { article: sampleArticle, related: [] };
    },
    async getFeaturedArticle() {
      calledMethods.push("getFeaturedArticle");
      return sampleArticle;
    },
    async getRelatedArticles() {
      calledMethods.push("getRelatedArticles");
      return [];
    },
    async getNews() {
      calledMethods.push("getNews");
      return [];
    },
    async getGuides() {
      calledMethods.push("getGuides");
      return [];
    },
    async getOpportunities() {
      calledMethods.push("getOpportunities");
      return [];
    },
    async getOpportunityBySlug() {
      calledMethods.push("getOpportunityBySlug");
      return null;
    },
    async search() {
      calledMethods.push("search");
      return {
        articles: [],
        opportunities: [],
        totalArticles: 0,
        totalOpportunities: 0,
      };
    },
    async getCategories() {
      calledMethods.push("getCategories");
      return [];
    },
    async getTags() {
      calledMethods.push("getTags");
      return [];
    },
    async getTaxonomy() {
      calledMethods.push("getTaxonomy");
      return { categories: [], tags: [], authors: [] };
    },
    async submitContactMessage() {
      calledMethods.push("submitContactMessage");
      return { id: "mock_1", message: "ok", isMockPreview: true };
    },
    async subscribeNewsletter() {
      calledMethods.push("subscribeNewsletter");
      return {
        accepted: true,
        status: "pending_verification",
        emailDeliveryConfigured: false,
        message: "ok",
        isMockPreview: true,
      };
    },
  };
}

test("provider selection defaults to mock and supports explicit mock or api modes", () => {
  const spyMock = createSpyMockProvider();
  const api = createApiContentProvider({ baseUrl: "http://localhost:4000" });

  // Unset defaults to mock (even when API URL is omitted)
  assert.equal(resolveConfiguredDataSource(undefined, undefined), "mock");
  assert.equal(resolveConfiguredDataSource("   ", undefined), "mock");
  assert.equal(
    selectContentProvider({
      dataSource: undefined,
      apiUrl: undefined,
      mockProvider: spyMock,
      apiProvider: api,
    }),
    spyMock
  );

  // Explicit mock mode
  assert.equal(
    selectContentProvider({
      dataSource: "mock",
      apiUrl: undefined,
      mockProvider: spyMock,
      apiProvider: api,
    }),
    spyMock
  );

  // Explicit api mode with valid backend URL (case-insensitive trimmed)
  assert.equal(resolveConfiguredDataSource(" API ", "http://localhost:4000/"), "api");
  assert.equal(
    selectContentProvider({
      dataSource: "api",
      apiUrl: "http://localhost:4000/",
      mockProvider: spyMock,
      apiProvider: api,
    }),
    api
  );
});

test("invalid provider selection fails clearly instead of falling back to mock", () => {
  const spyMock = createSpyMockProvider();

  assert.throws(
    () => parseQuillDataSource("postgres"),
    /Invalid NEXT_PUBLIC_QUILL_DATA_SOURCE/
  );

  assert.throws(
    () =>
      selectContentProvider({
        dataSource: "invalid-source",
        apiUrl: "http://localhost:4000",
        mockProvider: spyMock,
        apiProvider: apiContentProvider,
      }),
    (err: unknown) =>
      isApiError(err) &&
      err.code === "CONFIGURATION_ERROR" &&
      err.message.includes("NEXT_PUBLIC_QUILL_DATA_SOURCE")
  );
});

test("api mode requires valid NEXT_PUBLIC_QUILL_API_URL", () => {
  const spyMock = createSpyMockProvider();

  // Missing backend URL in api mode
  assert.throws(
    () =>
      selectContentProvider({
        dataSource: "api",
        apiUrl: undefined,
        mockProvider: spyMock,
        apiProvider: apiContentProvider,
      }),
    (err: unknown) =>
      isApiError(err) &&
      err.code === "CONFIGURATION_ERROR" &&
      err.message.includes("NEXT_PUBLIC_QUILL_API_URL")
  );

  // Malformed backend URL in api mode
  assert.throws(
    () =>
      selectContentProvider({
        dataSource: "api",
        apiUrl: "not-a-valid-url",
        mockProvider: spyMock,
        apiProvider: apiContentProvider,
      }),
    (err: unknown) =>
      isApiError(err) &&
      err.code === "CONFIGURATION_ERROR" &&
      err.message.includes("Invalid NEXT_PUBLIC_QUILL_API_URL")
  );
});

test("apiContentProvider conforms to ContentProvider, exposes client, fails explicitly on pending capabilities, and never falls back to mock", async () => {
  const spyMock = createSpyMockProvider();
  const provider = createApiContentProvider({ baseUrl: "http://localhost:4000" });

  assert.equal(provider.name, "api");
  assert.equal(typeof provider.client.get, "function");
  assert.equal(typeof provider.client.post, "function");

  const selected = selectContentProvider({
    dataSource: "api",
    apiUrl: "http://localhost:4000",
    mockProvider: spyMock,
    apiProvider: provider,
  });
  assert.equal(selected, provider);

  const expectedPendingCalls: Array<{
    capability: PendingApiCapabilityError["capability"];
    invoke: () => Promise<unknown>;
  }> = [
    { capability: "getArticles", invoke: () => selected.getArticles() },
    { capability: "getFeaturedArticle", invoke: () => selected.getFeaturedArticle() },
  ];

  for (const entry of expectedPendingCalls) {
    await assert.rejects(
      entry.invoke,
      (err: unknown) =>
        isPendingApiCapabilityError(err) &&
        err.code === "CAPABILITY_PENDING" &&
        err.status === 501 &&
        err.capability === entry.capability &&
        err.plannedEndpoint.startsWith("/api/v1/")
    );
  }

  // Mock provider must never be touched during API mode invocations
  assert.deepEqual(spyMock.calledMethods, []);

  // Without backend URL configured, invoking apiContentProvider fails with CONFIGURATION_ERROR
  const unconfigured = createApiContentProvider();
  const previousApiUrl = process.env.NEXT_PUBLIC_QUILL_API_URL;
  try {
    delete process.env.NEXT_PUBLIC_QUILL_API_URL;
    await assert.rejects(
      () => unconfigured.getArticles(),
      (err: unknown) =>
        isApiError(err) &&
        err.code === "CONFIGURATION_ERROR" &&
        err.message.includes("NEXT_PUBLIC_QUILL_API_URL")
    );
  } finally {
    if (previousApiUrl === undefined) {
      delete process.env.NEXT_PUBLIC_QUILL_API_URL;
    } else {
      process.env.NEXT_PUBLIC_QUILL_API_URL = previousApiUrl;
    }
  }
});
