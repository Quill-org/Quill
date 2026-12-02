import test from "node:test";
import assert from "node:assert/strict";

import { ApiError, createApiClient, isApiError } from "../src/lib/api/index.ts";
import {
  createQuillEngagementClient,
  toSafeEngagementErrorMessage,
  validateEngagementTarget,
  validateReportInput,
} from "../src/lib/engagement/index.ts";

function jsonEnvelope(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ ok: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function errorEnvelope(
  code: string,
  message: string,
  status: number
): Response {
  return new Response(JSON.stringify({ ok: false, error: { code, message } }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("engagement validation blocks invalid types, forbidden status/userId fields, and oversized explanations", () => {
  const validTarget = validateEngagementTarget({
    contentType: "opportunity",
    contentId: "opp_1",
  });
  assert.equal(validTarget.valid, true);

  const forbiddenTarget = validateEngagementTarget({
    contentType: "article",
    contentId: "art_1",
    userId: "usr_hijack",
  } as unknown as Parameters<typeof validateEngagementTarget>[0]);
  assert.equal(forbiddenTarget.valid, false);
  assert.match(forbiddenTarget.message || "", /cannot be sent/i);

  const validReport = validateReportInput({
    contentType: "news",
    contentId: "news_1",
    reason: "broken_link_or_resource",
    explanation: "  Official deadline link returns 404. ",
  });
  assert.equal(validReport.valid, true);
  assert.equal(
    validReport.data?.explanation,
    "Official deadline link returns 404."
  );

  const oversized = validateReportInput({
    contentType: "guide",
    contentId: "guide_1",
    reason: "other",
    explanation: "a".repeat(1001),
  });
  assert.equal(oversized.valid, false);
  assert.match(oversized.fieldErrors.explanation || "", /1000 characters/i);

  const statusOverride = validateReportInput({
    contentType: "article",
    contentId: "art_1",
    reason: "other",
    status: "resolved",
  } as unknown as Parameters<typeof validateReportInput>[0]);
  assert.equal(statusOverride.valid, false);
});

test("API engagement client handles bookmarks, favorites, reports, duplicate prevention, and fails cleanly without mock fallback", async () => {
  const calls: Array<{ url: string; method: string; credentials?: string; body: unknown }> = [];

  const sampleBookmark = {
    id: "bmk_1",
    contentId: "art_1",
    contentType: "news",
    slug: "african-science-funding-shift",
    title: "African Science Funding",
    summary: "Summary",
    category: "Policy",
    region: "Nigeria",
    readingTimeMinutes: 4,
    opportunityType: null,
    providerName: null,
    deadlineType: null,
    deadlineAt: null,
    status: "published",
    savedAt: "2026-12-02T10:00:00.000Z",
  };

  const sampleFavorite = {
    ...sampleBookmark,
    id: "fav_1",
    contentId: "opp_1",
    contentType: "opportunity",
    slug: "global-stem-fellowship-2027",
    title: "Global STEM Fellowship 2027",
    opportunityType: "fellowship",
    providerName: "IRC",
  };

  let bookmarkCount = 0;

  const http = createApiClient({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input, init) => {
      const url = String(input);
      const method = (init?.method || "GET").toUpperCase();
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      calls.push({ url, method, credentials: init?.credentials, body });

      if (url.endsWith("/api/v1/bookmarks") && method === "GET") {
        return jsonEnvelope({
          items: [sampleBookmark],
          pagination: { page: 1, pageSize: 24, total: 1, totalPages: 1 },
        });
      }

      if (url.endsWith("/api/v1/bookmarks") && method === "POST") {
        bookmarkCount += 1;
        if (bookmarkCount > 1) {
          return errorEnvelope(
            "CONFLICT",
            "This item is already in your bookmarks.",
            409
          );
        }
        return jsonEnvelope({ bookmark: sampleBookmark }, 201);
      }

      if (url.includes("/api/v1/bookmarks?") && method === "DELETE") {
        return jsonEnvelope({ removed: true, id: "bmk_1" });
      }

      if (url.includes("/api/v1/bookmarks/status")) {
        return jsonEnvelope({ bookmarked: true, bookmarkId: "bmk_1" });
      }

      if (url.endsWith("/api/v1/favorites") && method === "GET") {
        return jsonEnvelope({
          items: [sampleFavorite],
          pagination: { page: 1, pageSize: 24, total: 1, totalPages: 1 },
        });
      }

      if (url.endsWith("/api/v1/favorites") && method === "POST") {
        return jsonEnvelope({ favorite: sampleFavorite }, 201);
      }

      if (url.includes("/api/v1/favorites/status")) {
        return jsonEnvelope({ favorited: false, favoriteId: null });
      }

      if (url.endsWith("/api/v1/reports") && method === "POST") {
        if (body?.contentId === "rate-limited") {
          return errorEnvelope("RATE_LIMITED", "Too many reports", 429);
        }
        return jsonEnvelope(
          {
            submitted: true,
            reportId: "rpt_1",
            message:
              "Thank you. Your report has been recorded for review by the Quill editorial desk.",
          },
          201
        );
      }

      return errorEnvelope("UNAUTHORIZED", "Sign in required.", 401);
    },
  });

  const client = createQuillEngagementClient({
    http,
    resolveDataSource: () => "api",
  });

  const createdBmk = await client.addBookmark({
    contentType: "news",
    contentId: "art_1",
  });
  assert.equal(createdBmk.id, "bmk_1");

  // Duplicate conflict handled cleanly with visitor-safe error
  await assert.rejects(
    () => client.addBookmark({ contentType: "news", contentId: "art_1" }),
    (err: unknown) =>
      isApiError(err) &&
      err.status === 409 &&
      toSafeEngagementErrorMessage(err, "bookmark").includes("already bookmarked")
  );

  const bmkList = await client.listBookmarks();
  assert.equal(bmkList.items.length, 1);

  const bmkStatus = await client.getBookmarkStatus("news", "art_1");
  assert.equal(bmkStatus.bookmarked, true);
  assert.equal(bmkStatus.bookmarkId, "bmk_1");

  const removed = await client.removeBookmark({ id: "bmk_1" });
  assert.equal(removed.removed, true);

  const createdFav = await client.addFavorite({
    contentType: "opportunity",
    contentId: "opp_1",
  });
  assert.equal(createdFav.id, "fav_1");

  const favStatus = await client.getFavoriteStatus("opportunity", "opp_1");
  assert.equal(favStatus.favorited, false);

  const report = await client.submitReport({
    contentType: "news",
    contentId: "art_1",
    reason: "inaccurate_information",
    explanation: "Clarified statistic.",
  });
  assert.equal(report.submitted, true);
  assert.equal(report.reportId, "rpt_1");

  await assert.rejects(
    () =>
      client.submitReport({
        contentType: "news",
        contentId: "rate-limited",
        reason: "other",
      }),
    (err: unknown) =>
      isApiError(err) &&
      err.status === 429 &&
      toSafeEngagementErrorMessage(err, "report").includes("wait")
  );

  assert.ok(calls.every((call) => call.credentials === "include"));
});

test("Mock engagement mode stays isolated from API backend and enforces auth/duplicate/filter behavior", async () => {
  let signedIn = false;
  let apiTouched = false;

  const client = createQuillEngagementClient({
    http: {
      async get() {
        apiTouched = true;
        throw new Error("Mock mode must not invoke HTTP GET");
      },
      async post() {
        apiTouched = true;
        throw new Error("Mock mode must not invoke HTTP POST");
      },
      async delete() {
        apiTouched = true;
        throw new Error("Mock mode must not invoke HTTP DELETE");
      },
    },
    resolveDataSource: () => "mock",
    isMockAuthenticated: () => signedIn,
  });

  await assert.rejects(
    () => client.listBookmarks(),
    (err: unknown) => err instanceof ApiError && err.status === 401
  );

  signedIn = true;

  await client.addBookmark(
    { contentType: "news", contentId: "news-slug" },
    {
      contentType: "news",
      contentId: "news-slug",
      slug: "news-slug",
      title: "Sample News",
    }
  );
  await client.addFavorite(
    { contentType: "opportunity", contentId: "opp-slug" },
    {
      contentType: "opportunity",
      contentId: "opp-slug",
      slug: "opp-slug",
      title: "Sample Opp",
    }
  );

  // Duplicate mock bookmark throws 409 CONFLICT
  await assert.rejects(
    () => client.addBookmark({ contentType: "news", contentId: "news-slug" }),
    (err: unknown) => isApiError(err) && err.status === 409
  );

  const filteredBookmarks = await client.listBookmarks({ type: "guide" });
  assert.equal(filteredBookmarks.items.length, 0);
  assert.equal(filteredBookmarks.isMockPreview, true);

  const allFavorites = await client.listFavorites();
  assert.equal(allFavorites.items.length, 1);

  const reportOk = await client.submitReport({
    contentType: "news",
    contentId: "news-slug",
    reason: "outdated_content",
  });
  assert.equal(reportOk.isMockPreview, true);

  // Duplicate pending report rejected cleanly
  await assert.rejects(
    () =>
      client.submitReport({
        contentType: "news",
        contentId: "news-slug",
        reason: "outdated_content",
      }),
    (err: unknown) => isApiError(err) && err.status === 409
  );

  assert.equal(apiTouched, false);
});
