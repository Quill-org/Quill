import test from "node:test";
import assert from "node:assert/strict";

import {
  mapBackendArticleDetailPayload,
  toSafeArticleErrorMessage,
} from "../src/lib/api/article-mapper.ts";
import { isApiError } from "../src/lib/api/errors.ts";
import {
  isSafeMarkdownUrl,
  parseMarkdownBlocks,
  parseMarkdownInlines,
} from "../src/lib/markdown.ts";
import { createApiContentProvider } from "../src/services/providers/apiProvider.ts";
import { selectContentProvider } from "../src/services/providers/selector.ts";
import type { ContentProvider } from "../src/services/providers/types.ts";

function jsonEnvelope(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ ok: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("apiContentProvider retrieves article detail + related articles and encodes slugs cleanly", async () => {
  const requestedUrls: string[] = [];

  const backendDetailResponse = {
    article: {
      id: "cnt_100",
      slug: "grid-modernisation-2026",
      contentType: "article",
      title: "Rewiring Regional Transmission Grids",
      summary: "Field analysis of decentralized grid interconnectors.",
      bodyMarkdown:
        "## Overview\n\nPolicy **reforms** are accelerating *local* investment.\n\n- Solar minigrids\n- Storage corridors",
      coverImageUrl: "https://cdn.example.com/grid.png",
      coverImageAlt: "High voltage substation",
      category: { id: "cat_1", name: "Energy", slug: "energy" },
      author: {
        id: "aut_1",
        name: "Ngozi Adeyemi",
        slug: "ngozi-adeyemi",
        roleTitle: "Energy Desk Editor",
      },
      topics: ["Energy", "Grid"],
      tags: [
        { id: "tag_1", name: "Grid", slug: "grid" },
        { id: "tag_2", name: "West Africa", slug: "west-africa" },
      ],
      region: "Nigeria",
      sources: [
        {
          label: "NERC Annual Technical Filing",
          url: "https://nerc.gov.example/report.pdf",
          keyword: "Transmission loss benchmarks",
        },
        {
          label: "Blocked unsafe source",
          url: "javascript:alert(1)",
        },
      ],
      placements: ["hero", "featured"],
      readingTimeMinutes: 8,
      publishedAt: "2026-11-18T09:00:00.000Z",
      updatedAt: "2026-11-25T15:00:00.000Z",
    },
    related: [
      {
        id: "cnt_101",
        slug: "hydro-capacity-outlook",
        contentType: "news",
        title: "Hydro Capacity Outlook",
        summary: "Seasonal reservoir levels recover.",
        bodyMarkdown: "Related body.",
        publishedAt: "2026-11-10T00:00:00.000Z",
      },
    ],
  };

  const provider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes("includeRelated=1")) {
        return jsonEnvelope(backendDetailResponse);
      }
      return jsonEnvelope(backendDetailResponse.article);
    },
  });

  const detail = await provider.getArticleWithRelated("grid-modernisation-2026");
  assert.ok(detail);
  assert.equal(
    requestedUrls[0],
    "http://localhost:4000/api/v1/articles/grid-modernisation-2026?includeRelated=1"
  );
  assert.equal(detail.article.slug, "grid-modernisation-2026");
  assert.equal(
    detail.article.excerpt,
    "Field analysis of decentralized grid interconnectors."
  );
  assert.ok(detail.article.bodyMarkdown?.includes("## Overview"));
  assert.equal(detail.article.updatedAt, "November 25, 2026");
  assert.equal(detail.article.readingTime, "8 min read");
  assert.equal(detail.article.category, "Energy");
  assert.equal(detail.article.author.name, "Ngozi Adeyemi");
  assert.equal(detail.article.author.role, "Energy Desk Editor");
  assert.deepEqual(detail.article.topics, ["Energy", "Grid", "West Africa"]);
  assert.equal(detail.article.sources?.length, 1);
  assert.equal(detail.article.sources?.[0].title, "NERC Annual Technical Filing");
  assert.equal(detail.article.sources?.[0].publisher, "nerc.gov.example");
  assert.equal(detail.related.length, 1);
  assert.equal(detail.related[0].slug, "hydro-capacity-outlook");

  // Direct slug endpoint + URL encoding on special slug inputs
  const single = await provider.getArticleBySlug("slug with spaces");
  assert.ok(single);
  assert.equal(
    requestedUrls[1],
    "http://localhost:4000/api/v1/articles/slug%20with%20spaces"
  );

  // getRelatedArticles slice check
  const related = await provider.getRelatedArticles(detail.article, 1);
  assert.equal(related.length, 1);
  assert.equal(
    requestedUrls[2],
    "http://localhost:4000/api/v1/articles/grid-modernisation-2026?includeRelated=1"
  );
});

test("markdown parser supports editorial syntax while blocking XSS, raw HTML, and unsafe URLs", () => {
  const sampleMarkdown = [
    "# Main Heading",
    "",
    "Paragraph with **bold**, *italic*, `inline_code`, and a [safe link](https://quill.example.com/brief).",
    "",
    "### Subsection Heading",
    "",
    "> Quoted policy note across lines.",
    "",
    "- First bullet",
    "- Second bullet",
    "",
    "1. Ordered step one",
    "2. Ordered step two",
    "",
    "```ts",
    "const status = 'published';",
    "```",
    "",
    "---",
  ].join("\n");

  const blocks = parseMarkdownBlocks(sampleMarkdown);
  assert.equal(blocks[0]?.type, "heading");
  assert.equal(blocks[1]?.type, "paragraph");
  assert.equal(blocks[2]?.type, "heading");
  assert.equal(blocks[3]?.type, "blockquote");
  assert.equal(blocks[4]?.type, "list");
  assert.equal(blocks[4]?.type === "list" && blocks[4].ordered, false);
  assert.equal(blocks[5]?.type, "list");
  assert.equal(blocks[5]?.type === "list" && blocks[5].ordered, true);
  assert.equal(blocks[6]?.type, "code");
  assert.equal(blocks[7]?.type, "hr");

  // Security: dangerous schemes must be downgraded to inert text nodes, never links
  assert.equal(isSafeMarkdownUrl("https://example.org/docs"), true);
  assert.equal(isSafeMarkdownUrl("/articles/example"), true);
  assert.equal(isSafeMarkdownUrl("#section-1"), true);
  assert.equal(isSafeMarkdownUrl("javascript:alert(1)"), false);
  assert.equal(isSafeMarkdownUrl("&#106;avascript:alert(1)"), false);
  assert.equal(isSafeMarkdownUrl("javascript&colon;alert(1)"), false);
  assert.equal(isSafeMarkdownUrl("data:text/html,<script>alert(1)</script>"), false);
  assert.equal(isSafeMarkdownUrl("//evil.example.com/payload"), false);

  const unsafeInlines = parseMarkdownInlines(
    "Click [bad](javascript:alert(1)) or [ok](https://example.org) and <script>alert(1)</script>"
  );
  const linkHrefs = unsafeInlines
    .filter((node) => node.type === "link")
    .map((node) => node.href);
  assert.deepEqual(linkHrefs, ["https://example.org"]);

  const rawHtmlBlocks = parseMarkdownBlocks("<img src=x onerror=alert(1)>");
  assert.equal(rawHtmlBlocks[0]?.type, "paragraph");

  // Empty body returns no blocks safely
  assert.deepEqual(parseMarkdownBlocks("   \n  "), []);
});

test("missing optional article fields, empty bodies, invalid payloads, 404s, and server errors behave properly", async () => {
  // Missing optional fields + empty bodyMarkdown
  const minimal = mapBackendArticleDetailPayload({
    slug: "minimal-story",
    title: "Minimal Story",
    bodyMarkdown: "",
    summary: null,
    category: null,
    author: null,
    sources: null,
  });
  assert.equal(minimal.article.category, "Editorial");
  assert.equal(minimal.article.author.name, "Quill Editorial Desk");
  assert.equal(minimal.article.bodyMarkdown, undefined);
  assert.deepEqual(minimal.related, []);

  // Invalid payload throws INVALID_RESPONSE
  assert.throws(
    () => mapBackendArticleDetailPayload({ article: { slug: "missing-title" } }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );
  assert.throws(
    () =>
      mapBackendArticleDetailPayload({
        article: { slug: "ok-slug", title: "Ok" },
        related: "not-an-array",
      }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );

  let mockCalled = false;
  const spyMock = {
    name: "mock",
    async getArticleWithRelated() {
      mockCalled = true;
      return null;
    },
  } as unknown as ContentProvider;

  // 404 returns null cleanly (for Next.js notFound())
  const notFoundProvider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: "NOT_FOUND", message: "Article not found." },
        }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      ),
  });
  assert.equal(await notFoundProvider.getArticleWithRelated("nonexistent-slug"), null);
  assert.equal(await notFoundProvider.getArticleBySlug("nonexistent-slug"), null);

  // 500 & network errors propagate cleanly (never disguised as 404 or mock fallback)
  const serverErrProvider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: "INTERNAL_ERROR", message: "Database error" },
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
    () => selected.getArticleWithRelated("any-slug"),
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
    () => networkErrProvider.getArticleBySlug("any-slug"),
    (err: unknown) => isApiError(err) && err.code === "NETWORK_ERROR"
  );

  assert.equal(mockCalled, false);

  const safeMsg = toSafeArticleErrorMessage({
    code: "NETWORK_ERROR",
    message: "Failed connecting to http://internal:4000/api/v1/articles/x",
  });
  assert.equal(safeMsg.includes("internal:4000"), false);
});

test("mock mode continues serving article details independently", async () => {
  let mockCalled = false;
  const mockStub = {
    name: "mock",
    async getArticleWithRelated() {
      mockCalled = true;
      return null;
    },
  } as unknown as ContentProvider;

  const selected = selectContentProvider({
    dataSource: "mock",
    apiUrl: undefined,
    mockProvider: mockStub,
    apiProvider: createApiContentProvider({ baseUrl: "http://localhost:4000" }),
  });

  await selected.getArticleWithRelated("taiwan-tsmc-semiconductor-geopolitics");
  assert.equal(mockCalled, true);
});
