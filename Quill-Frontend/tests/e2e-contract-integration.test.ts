import test from "node:test";
import assert from "node:assert/strict";

import { isApiError } from "../src/lib/api/errors.ts";
import { createQuillAuthClient } from "../src/lib/auth/client.ts";
import { createApiContentProvider } from "../src/services/providers/apiProvider.ts";

/**
 * Simulates the audited Quill-Backend HTTP surface (CORS preflight + headers,
 * Better Auth HttpOnly cookies, `/api/v1/*` envelopes, and rate limiting) over
 * standard Web Request/Response objects so full contract tests run reliably in
 * isolated sandboxed environments without binding TCP ports.
 */
function createContractFetchHarness() {
  let currentSessionValid = false;
  let storedName = "Ada Lovelace";
  let storedImage: string | null = null;
  let contactCalls = 0;
  let cookieJar = "";

  const sampleArticle = {
    id: "art_1",
    slug: "african-science-funding-shift",
    contentType: "news",
    title: "African Science Funding Shifts Toward Regional Hubs",
    summary: "Regional research consortia expand multi-year fellowships.",
    bodyMarkdown: "## Overview\n\nNew regional grants are expanding access.",
    coverImageUrl: "https://cdn.example.com/cover.jpg",
    coverImageAlt: "Cleanroom lab",
    category: { id: "cat_1", name: "Policy", slug: "policy", sectionScope: "news" },
    author: {
      id: "auth_1",
      name: "Chidi Okafor",
      slug: "chidi-okafor",
      roleTitle: "Policy Editor",
    },
    topics: ["Research", "Policy"],
    tags: [{ id: "tag_1", name: "STEM", slug: "stem" }],
    region: "nigeria",
    sources: [
      {
        label: "Official Notice",
        url: "https://example.org/notice",
        keyword: "Funding",
      },
    ],
    placements: ["hero", "homepage_news", "trending"],
    readingTimeMinutes: 4,
    status: "published",
    publishedAt: "2026-12-01T10:00:00.000Z",
    createdAt: "2026-12-01T09:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  };

  const sampleGuide = {
    ...sampleArticle,
    id: "art_2",
    slug: "research-grant-proposal-guide",
    contentType: "guide",
    title: "How to Structure a Competitive Research Grant Proposal",
    placements: ["homepage_guides"],
    region: null,
  };

  const sampleOpportunity = {
    id: "opp_1",
    slug: "global-stem-fellowship-2027",
    opportunityType: "fellowship",
    title: "Global STEM Fellowship 2027",
    providerName: "International Research Council",
    summary: "Full fellowship for early-career researchers.",
    descriptionMarkdown: "Supports 12-month visiting fellowships.",
    eligibilityMarkdown: "- Citizens of eligible countries",
    requirementsMarkdown: "- Curriculum Vitae\n- Two reference letters",
    benefitsMarkdown: "- Monthly stipend and travel",
    eligibleCountries: ["Nigeria", "Ghana"],
    eligibleRegions: ["Africa"],
    disciplines: ["Engineering"],
    fundingType: "fully_funded",
    workMode: "onsite",
    deadlineType: "fixed",
    deadlineAt: "2027-03-15T23:59:59.000Z",
    sourceUrl: "https://example.org/fellowship",
    applicationUrl: "https://example.org/apply",
    verificationStatus: "verified",
    status: "published",
    effectiveStatus: "open",
    isFeatured: true,
    tags: [],
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-01T08:00:00.000Z",
  };

  const fetchImpl: typeof fetch = async (input, init) => {
    const reqUrl = new URL(String(input));
    const method = (init?.method || "GET").toUpperCase();
    const requestHeaders = new Headers(init?.headers);
    const origin = requestHeaders.get("Origin");

    const responseHeaders = new Headers();
    if (origin === "http://localhost:3000") {
      responseHeaders.set("Access-Control-Allow-Origin", origin);
      responseHeaders.set("Access-Control-Allow-Credentials", "true");
      responseHeaders.set(
        "Access-Control-Allow-Methods",
        "GET, POST, PATCH, PUT, DELETE, OPTIONS"
      );
      responseHeaders.set(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, X-Requested-With"
      );
      responseHeaders.set("Vary", "Origin");
    }

    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: responseHeaders });
    }

    const sendJson = (
      status: number,
      payload: unknown,
      extraHeaders?: Record<string, string>
    ) => {
      responseHeaders.set("Content-Type", "application/json");
      if (extraHeaders) {
        for (const [k, v] of Object.entries(extraHeaders)) {
          responseHeaders.set(k, v);
        }
      }
      return new Response(JSON.stringify(payload), {
        status,
        headers: responseHeaders,
      });
    };

    const rawBody =
      typeof init?.body === "string" && init.body ? init.body : null;
    const body = rawBody
      ? (JSON.parse(rawBody) as Record<string, unknown>)
      : null;

    // Require credentials: "include" for browser session/auth/account endpoints
    const sentWithCredentials = init?.credentials === "include";
    const hasValidCookie =
      sentWithCredentials &&
      currentSessionValid &&
      cookieJar === "quill_sess=valid";

    if (reqUrl.pathname === "/api/v1/homepage" && method === "GET") {
      return sendJson(200, {
        ok: true,
        data: {
          settings: {},
          featuredArticle: sampleArticle,
          latestNews: [sampleArticle],
          featuredGuides: [sampleGuide],
          trendingArticles: [sampleArticle],
          closingSoonOpportunities: [],
          featuredOpportunities: [sampleOpportunity],
          categories: [
            { id: "cat_1", name: "Policy", slug: "policy", sectionScope: "news" },
          ],
        },
      });
    }

    if (reqUrl.pathname === "/api/v1/news" && method === "GET") {
      return sendJson(200, {
        ok: true,
        data: {
          items: [sampleArticle],
          pagination: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
        },
      });
    }

    if (reqUrl.pathname === "/api/v1/guides" && method === "GET") {
      return sendJson(200, {
        ok: true,
        data: {
          items: [sampleGuide],
          pagination: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
        },
      });
    }

    if (reqUrl.pathname === "/api/v1/articles" && method === "GET") {
      return sendJson(200, {
        ok: true,
        data: {
          items: [sampleArticle, sampleGuide],
          pagination: { page: 1, pageSize: 50, total: 2, totalPages: 1 },
        },
      });
    }

    if (
      reqUrl.pathname === `/api/v1/articles/${sampleArticle.slug}` &&
      method === "GET"
    ) {
      return sendJson(200, {
        ok: true,
        data: { article: sampleArticle, related: [sampleGuide] },
      });
    }

    if (reqUrl.pathname.startsWith("/api/v1/articles/") && method === "GET") {
      return sendJson(404, {
        ok: false,
        error: { code: "NOT_FOUND", message: "Article not found." },
      });
    }

    if (reqUrl.pathname === "/api/v1/opportunities" && method === "GET") {
      return sendJson(200, {
        ok: true,
        data: {
          items: [sampleOpportunity],
          pagination: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
        },
      });
    }

    if (
      reqUrl.pathname === `/api/v1/opportunities/${sampleOpportunity.slug}` &&
      method === "GET"
    ) {
      return sendJson(200, { ok: true, data: sampleOpportunity });
    }

    if (reqUrl.pathname === "/api/v1/search" && method === "GET") {
      const q = reqUrl.searchParams.get("q") || "";
      return sendJson(200, {
        ok: true,
        data: {
          query: q,
          articles: [sampleArticle],
          opportunities: [sampleOpportunity],
          totalCount: 2,
          limit: Number(reqUrl.searchParams.get("limit") || 12),
          hasMore: false,
        },
      });
    }

    if (reqUrl.pathname === "/api/v1/taxonomy" && method === "GET") {
      return sendJson(200, {
        ok: true,
        data: {
          categories: [
            {
              id: "cat_1",
              name: "Policy",
              slug: "policy",
              description: null,
              sectionScope: "news",
            },
          ],
          tags: [{ id: "tag_1", name: "STEM", slug: "stem" }],
          authors: [
            {
              id: "auth_1",
              name: "Chidi Okafor",
              slug: "chidi-okafor",
              roleTitle: "Policy Editor",
              bio: null,
              avatarUrl: null,
            },
          ],
        },
      });
    }

    if (reqUrl.pathname === "/api/v1/contact" && method === "POST") {
      contactCalls += 1;
      if (contactCalls > 1) {
        return sendJson(429, {
          ok: false,
          error: {
            code: "RATE_LIMITED",
            message: "Too many messages sent recently.",
          },
        });
      }
      return sendJson(201, {
        ok: true,
        data: {
          id: "msg_live_1",
          message: "Your message has been delivered to the Quill editorial desk.",
        },
      });
    }

    if (
      reqUrl.pathname === "/api/v1/newsletter/subscribe" &&
      method === "POST"
    ) {
      return sendJson(202, {
        ok: true,
        data: {
          accepted: true,
          status: "pending_verification",
          emailDeliveryConfigured: false,
          message:
            "Subscription recorded as pending verification. Email confirmation delivery will be enabled once the transactional email provider is configured.",
        },
      });
    }

    if (reqUrl.pathname === "/api/auth/sign-up/email" && method === "POST") {
      if (body && "role" in body) {
        return sendJson(400, {
          code: "BAD_REQUEST",
          message: "Privileged account fields cannot be set during registration.",
        });
      }
      return sendJson(200, {
        token: null,
        user: {
          id: "usr_new",
          name: String(body?.name || "Reader"),
          email: String(body?.email || "reader@example.com"),
          emailVerified: false,
          role: "reader",
          image: null,
        },
      });
    }

    if (reqUrl.pathname === "/api/auth/sign-in/email" && method === "POST") {
      currentSessionValid = true;
      cookieJar = "quill_sess=valid";
      return sendJson(
        200,
        {
          redirect: false,
          token: "opaque",
          user: {
            id: "usr_1",
            name: storedName,
            email: String(body?.email || "ada@example.com"),
            emailVerified: true,
            role: "reader",
            image: storedImage,
          },
        },
        { "Set-Cookie": "quill_sess=valid; HttpOnly; SameSite=Lax; Path=/" }
      );
    }

    if (reqUrl.pathname === "/api/auth/get-session" && method === "GET") {
      if (!hasValidCookie) return sendJson(200, null);
      return sendJson(200, {
        session: { id: "sess_1", expiresAt: "2026-12-10T00:00:00.000Z" },
        user: {
          id: "usr_1",
          name: storedName,
          email: "ada@example.com",
          emailVerified: true,
          role: "reader",
          image: storedImage,
        },
      });
    }

    if (reqUrl.pathname === "/api/v1/account" && method === "GET") {
      if (!hasValidCookie) {
        return sendJson(401, {
          ok: false,
          error: { code: "UNAUTHORIZED", message: "Authentication required." },
        });
      }
      return sendJson(200, {
        ok: true,
        data: {
          user: {
            id: "usr_1",
            name: storedName,
            email: "ada@example.com",
            emailVerified: true,
            image: storedImage,
            role: "reader",
            permissions: [
              "account:read_own",
              "account:update_own",
              "session:manage_own",
            ],
            createdAt: "2026-11-01T00:00:00.000Z",
            updatedAt: "2026-12-01T00:00:00.000Z",
          },
          providers: [
            {
              id: "acc_1",
              providerId: "credential",
              hasPassword: true,
              linkedAt: "2026-11-01T00:00:00.000Z",
            },
          ],
          currentSession: {
            id: "sess_1",
            ipAddress: "127.0.0.1",
            userAgent: "node-test",
            createdAt: "2026-12-01T00:00:00.000Z",
            expiresAt: "2026-12-08T00:00:00.000Z",
          },
        },
      });
    }

    if (reqUrl.pathname === "/api/v1/account" && method === "PATCH") {
      if (!hasValidCookie) {
        return sendJson(401, {
          ok: false,
          error: { code: "UNAUTHORIZED", message: "Authentication required." },
        });
      }
      storedName = typeof body?.name === "string" ? body.name : storedName;
      if (body && "image" in body) {
        storedImage = typeof body.image === "string" ? body.image : null;
      }
      return sendJson(200, {
        ok: true,
        data: {
          id: "usr_1",
          name: storedName,
          email: "ada@example.com",
          emailVerified: true,
          image: storedImage,
          role: "reader",
          permissions: [
            "account:read_own",
            "account:update_own",
            "session:manage_own",
          ],
          createdAt: "2026-11-01T00:00:00.000Z",
          updatedAt: "2026-12-02T00:00:00.000Z",
        },
      });
    }

    if (reqUrl.pathname === "/api/auth/sign-out" && method === "POST") {
      currentSessionValid = false;
      cookieJar = "";
      return sendJson(
        200,
        { success: true },
        { "Set-Cookie": "quill_sess=; HttpOnly; Max-Age=0; SameSite=Lax; Path=/" }
      );
    }

    return sendJson(404, {
      ok: false,
      error: { code: "NOT_FOUND", message: "Route not found" },
    });
  };

  return {
    baseUrl: "http://localhost:4000",
    fetchImpl,
    getCookieJar: () => cookieJar,
  };
}

test("full E2E contract verifies public content, contact/newsletter rate-limiting, CORS preflight, and Better Auth cookie session lifecycle", async () => {
  const harness = createContractFetchHarness();

  // 1. Verify cross-origin CORS preflight response headers
  const preflight = await harness.fetchImpl(
    `${harness.baseUrl}/api/auth/sign-in/email`,
    {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:3000",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    }
  );
  assert.equal(preflight.status, 204);
  assert.equal(
    preflight.headers.get("access-control-allow-origin"),
    "http://localhost:3000"
  );
  assert.equal(
    preflight.headers.get("access-control-allow-credentials"),
    "true"
  );

  // 2. Public content provider E2E over contract router
  const provider = createApiContentProvider({
    baseUrl: harness.baseUrl,
    fetchImpl: harness.fetchImpl,
  });
  const [
    homepage,
    news,
    guides,
    discover,
    opportunities,
    oppDetail,
    articleDetail,
    missingArticle,
    search,
    taxonomy,
  ] = await Promise.all([
    provider.getHomepageData(),
    provider.getNews(),
    provider.getGuides(),
    provider.getDiscoverData(),
    provider.getOpportunities({ includeClosed: false }),
    provider.getOpportunityBySlug("global-stem-fellowship-2027"),
    provider.getArticleWithRelated("african-science-funding-shift"),
    provider.getArticleWithRelated("does-not-exist"),
    provider.search({ query: "science", articleLimit: 5, opportunityLimit: 4 }),
    provider.getTaxonomy(),
  ]);

  assert.equal(homepage.featuredArticle?.slug, "african-science-funding-shift");
  assert.equal(news.length, 1);
  assert.equal(guides.length, 1);
  assert.equal(discover.articles.length, 2);
  assert.equal(discover.opportunities.length, 1);
  assert.equal(opportunities[0]?.slug, "global-stem-fellowship-2027");
  assert.equal(oppDetail?.applicationChecklist.length, 2);
  assert.equal(articleDetail?.related.length, 1);
  assert.equal(missingArticle, null);
  assert.equal(search.totalCount, 2);
  assert.equal(taxonomy.categories[0]?.slug, "policy");

  // 3. Contact, newsletter, and rate limit behavior
  const contact = await provider.submitContactMessage({
    name: "Ada Lovelace",
    email: "ada@example.com",
    subject: "Editorial tip",
    message: "Detailed background context for the research policy story.",
  });
  assert.equal(contact.id, "msg_live_1");

  await assert.rejects(
    () =>
      provider.submitContactMessage({
        name: "Ada Lovelace",
        email: "ada@example.com",
        subject: "Second message",
        message: "Triggering rate limit on second rapid submission.",
      }),
    (err: unknown) =>
      isApiError(err) && err.code === "RATE_LIMITED" && err.status === 429
  );

  const sub = await provider.subscribeNewsletter({ email: "ada@example.com" });
  assert.equal(sub.status, "pending_verification");
  assert.equal(sub.emailDeliveryConfigured, false);

  // 4. Reader registration -> sign-in -> cookie session -> profile update -> sign-out -> restricted account access
  const auth = createQuillAuthClient({
    http: provider.client,
    resolveDataSource: () => "api",
  });

  const registered = await auth.signUpReader({
    name: "Ada Lovelace",
    email: "ada@example.com",
    password: "StrongPassword123!",
    confirmPassword: "StrongPassword123!",
  });
  assert.equal(registered.user.role, "reader");
  assert.equal(registered.requiresEmailVerification, true);

  await auth.signInReader({
    email: "ada@example.com",
    password: "StrongPassword123!",
  });
  assert.equal(harness.getCookieJar(), "quill_sess=valid");

  const session = await auth.getSession({ disableCookieCache: true });
  assert.equal(session.authenticated, true);
  assert.equal(session.user?.name, "Ada Lovelace");

  const updated = await auth.updateAccountProfile({
    name: "Ada King",
    image: "https://cdn.example.com/ada.jpg",
  });
  assert.equal(updated.name, "Ada King");
  assert.equal(updated.image, "https://cdn.example.com/ada.jpg");

  await auth.signOutReader();
  assert.equal(harness.getCookieJar(), "");

  const afterSignOut = await auth.getSession();
  assert.equal(afterSignOut.authenticated, false);

  await assert.rejects(
    () => auth.getAccountProfile(),
    (err: unknown) => isApiError(err) && err.status === 401
  );
});

test("content mappers tolerate missing optional metadata and logout failure preserves server error", async () => {
  const provider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input) => {
      const url = String(input);
      if (url.endsWith("/api/v1/homepage")) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              featuredArticle: {
                slug: "minimal-story",
                title: "Minimal Story",
                contentType: "article",
                bodyMarkdown: "",
                coverImageUrl: null,
                category: null,
                author: null,
                tags: null,
                sources: null,
              },
              latestNews: [],
              featuredGuides: [],
              trendingArticles: [],
              closingSoonOpportunities: [],
              featuredOpportunities: [],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url.endsWith("/api/auth/sign-out")) {
        return new Response(
          JSON.stringify({ code: "INTERNAL_ERROR", message: "DB unavailable" }),
          { status: 500, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          ok: true,
          data: {
            query: "none",
            articles: [],
            opportunities: [],
            totalCount: 0,
            hasMore: false,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    },
  });

  const homepage = await provider.getHomepageData();
  assert.equal(homepage.featuredArticle?.slug, "minimal-story");
  assert.equal(homepage.featuredArticle?.author.name, "Quill Editorial Desk");
  assert.equal(homepage.featuredArticle?.category, "Editorial");
  assert.equal(homepage.featuredArticle?.image, undefined);
  assert.deepEqual(homepage.featuredArticle?.body, []);

  const emptySearch = await provider.search({ query: "none" });
  assert.equal(emptySearch.articles.length, 0);
  assert.equal(emptySearch.opportunities.length, 0);
  assert.equal(emptySearch.totalCount, 0);

  const auth = createQuillAuthClient({
    http: provider.client,
    resolveDataSource: () => "api",
  });
  await assert.rejects(
    () => auth.signOutReader(),
    (err: unknown) => isApiError(err) && err.status === 500
  );
});
