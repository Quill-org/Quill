import test from "node:test";
import assert from "node:assert/strict";

import { isApiError } from "../src/lib/api/errors.ts";
import {
  mapBackendOpportunitiesResponseToFrontend,
  mapBackendOpportunityDetailPayload,
  toSafeOpportunityErrorMessage,
} from "../src/lib/api/opportunities-mapper.ts";
import { createApiContentProvider } from "../src/services/providers/apiProvider.ts";
import { selectContentProvider } from "../src/services/providers/selector.ts";
import type { ContentProvider } from "../src/services/providers/types.ts";

function jsonEnvelope(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ ok: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("apiContentProvider.getOpportunities calls /api/v1/opportunities with supported filters and maps items", async () => {
  const requestedUrls: string[] = [];

  const backendListPayload = {
    items: [
      {
        id: "opp_1",
        slug: "commonwealth-shared-2027",
        opportunityType: "scholarship",
        title: "Commonwealth Shared Scholarships",
        providerName: "CSC UK",
        summary: "Full tuition and living stipend for Master's degrees.",
        descriptionMarkdown: "Paragraph one.\n\nParagraph two.",
        eligibilityMarkdown: "Citizens of eligible Commonwealth countries.",
        requirementsMarkdown: "- Submit university admission form\n- Upload transcripts",
        benefitsMarkdown: "- Full tuition fee waiver\n- Monthly stipend",
        eligibleCountries: ["Nigeria", "Ghana"],
        eligibleRegions: ["Africa"],
        fundingType: "fully_funded",
        fundingAmount: null,
        location: "United Kingdom",
        deadlineType: "fixed",
        deadlineAt: "2026-12-08T16:00:00.000Z",
        applicationUrl: "https://example.org/apply-csc",
        sourceUrl: "https://example.org/source-csc",
        effectiveStatus: "closing_soon",
        status: "published",
      },
      {
        id: "opp_2",
        slug: "minimal-fellowship-2027",
        opportunityType: "fellowship",
        title: "Minimal Policy Fellowship",
        providerName: null,
        summary: "Short fellowship description.",
        eligibilityMarkdown: null,
        requirementsMarkdown: null,
        eligibleCountries: [],
        eligibleRegions: [],
        location: null,
        deadlineType: "ongoing",
        deadlineAt: null,
        applicationUrl: "javascript:alert(1)", // unsafe URL rejected
        effectiveStatus: "open",
        status: "published",
      },
    ],
    pagination: { page: 1, pageSize: 50, total: 2, totalPages: 1 },
  };

  const provider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input) => {
      requestedUrls.push(String(input));
      return jsonEnvelope(backendListPayload);
    },
  });

  const openItems = await provider.getOpportunities({ includeClosed: false });
  assert.equal(
    requestedUrls[0],
    "http://localhost:4000/api/v1/opportunities?availability=open&pageSize=50"
  );
  assert.equal(openItems.length, 2);

  assert.equal(openItems[0].slug, "commonwealth-shared-2027");
  assert.equal(openItems[0].type, "Scholarship");
  assert.equal(openItems[0].status, "closing-soon");
  assert.equal(openItems[0].organization, "CSC UK");
  assert.equal(openItems[0].deadline, "December 8, 2026");
  assert.equal(openItems[0].funding, "Fully funded");
  assert.equal(
    openItems[0].eligibility,
    "Citizens of eligible Commonwealth countries."
  );
  assert.deepEqual(openItems[0].applicationChecklist, [
    "Submit university admission form",
    "Upload transcripts",
  ]);
  assert.equal(openItems[0].applicationUrl, "https://example.org/apply-csc");

  // Missing optional fields handled safely without inventing eligibility or URLs
  assert.equal(openItems[1].organization, "Verified Provider");
  assert.equal(openItems[1].eligibility, "");
  assert.deepEqual(openItems[1].applicationChecklist, []);
  assert.equal(openItems[1].deadline, "Ongoing");
  assert.equal(openItems[1].location, "Global");
  assert.equal(openItems[1].applicationUrl, undefined);

  // Additional query parameters: type, status, region, sort, page, limit clamped
  await provider.getOpportunities({
    type: "Fellowship",
    status: "closing-soon",
    region: "Africa",
    sort: "latest",
    page: 2,
    limit: 120,
  });
  assert.equal(
    requestedUrls[1],
    "http://localhost:4000/api/v1/opportunities?type=fellowship&availability=closing_soon&region=Africa&sort=latest&page=2&pageSize=50"
  );
});

test("apiContentProvider.getOpportunityBySlug retrieves detail and connects seamlessly with Discover slugs", async () => {
  const requestedUrls: string[] = [];

  const detailRecord = {
    id: "opp_discover_1",
    slug: "chevening-fellowship-2027",
    opportunityType: "fellowship",
    title: "Policy Leadership Fellowship",
    providerName: "Global Policy Institute",
    summary: "10-month residential policy fellowship.",
    descriptionMarkdown: "## Overview\n\nDetailed fellowship description with [official notes](https://example.org/notes).",
    eligibilityMarkdown: null,
    requirementsMarkdown: "1. Curriculum Vitae\n2. Research proposal",
    benefitsMarkdown: "- Full stipend\n- Travel grant",
    eligibleCountries: ["Nigeria", "Kenya"],
    fundingAmount: "$35,000 stipend",
    location: "London, UK",
    deadlineType: "fixed",
    deadlineAt: "2027-01-15T23:59:59.000Z",
    applicationUrl: "https://example.org/apply",
    sourceUrl: "https://example.org/source",
    effectiveStatus: "open",
    status: "published",
  };

  const provider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes("/api/v1/articles")) {
        return jsonEnvelope({
          items: [],
          pagination: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
        });
      }
      if (url.endsWith("/api/v1/opportunities?availability=open&pageSize=50")) {
        return jsonEnvelope({
          items: [detailRecord],
          pagination: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
        });
      }
      return jsonEnvelope(detailRecord);
    },
  });

  // Parity between Discover opportunity card slug and Opportunity detail lookup
  const discover = await provider.getDiscoverData();
  const discoveredSlug = discover.opportunities[0]?.slug;
  assert.equal(discoveredSlug, "chevening-fellowship-2027");

  const detail = await provider.getOpportunityBySlug(discoveredSlug);
  assert.ok(detail);
  assert.equal(
    requestedUrls.at(-1),
    "http://localhost:4000/api/v1/opportunities/chevening-fellowship-2027"
  );
  assert.equal(detail.eligibility, "Nigeria, Kenya");
  assert.ok(detail.descriptionMarkdown?.includes("## Overview"));
  assert.ok(detail.benefitsMarkdown?.includes("Full stipend"));
  assert.deepEqual(detail.applicationChecklist, [
    "Curriculum Vitae",
    "Research proposal",
  ]);
  assert.equal(detail.funding, "$35,000 stipend");

  // Also supports { opportunity, related } envelope cleanly
  const wrappedDetail = mapBackendOpportunityDetailPayload({
    opportunity: detailRecord,
    related: [],
  });
  assert.equal(wrappedDetail.slug, "chevening-fellowship-2027");
});

test("empty opportunity collections, invalid responses, 404s, and server errors behave cleanly without mock fallback", async () => {
  const empty = mapBackendOpportunitiesResponseToFrontend({
    items: [],
    pagination: { page: 1, pageSize: 50, total: 0, totalPages: 0 },
  });
  assert.deepEqual(empty.items, []);

  assert.throws(
    () => mapBackendOpportunitiesResponseToFrontend({ items: "bad" }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );
  assert.throws(
    () => mapBackendOpportunityDetailPayload({ slug: "missing-title" }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );

  // Genuine 404 -> null for notFound()
  const notFoundProvider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: "NOT_FOUND", message: "Opportunity not found." },
        }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      ),
  });
  assert.equal(await notFoundProvider.getOpportunityBySlug("missing-opp"), null);

  let mockCalled = false;
  const spyMock = {
    name: "mock",
    async getOpportunities() {
      mockCalled = true;
      return [];
    },
    async getOpportunityBySlug() {
      mockCalled = true;
      return null;
    },
  } as unknown as ContentProvider;

  // 500 & network errors propagate (never masked as 404 or mock fallback)
  const serverErrProvider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: "INTERNAL_ERROR", message: "DB failed" },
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
    () => selected.getOpportunities(),
    (err: unknown) =>
      isApiError(err) && err.code === "INTERNAL_ERROR" && err.status === 500
  );
  await assert.rejects(
    () => selected.getOpportunityBySlug("any-opp"),
    (err: unknown) =>
      isApiError(err) && err.code === "INTERNAL_ERROR" && err.status === 500
  );
  assert.equal(mockCalled, false);

  const safeMsg = toSafeOpportunityErrorMessage({
    code: "NETWORK_ERROR",
    message: "Failed hitting http://internal:4000/api/v1/opportunities",
  });
  assert.equal(safeMsg.includes("internal:4000"), false);
});

test("mock mode continues serving mock opportunities independently", async () => {
  let mockCalled = false;
  const mockStub = {
    name: "mock",
    async getOpportunities() {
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

  await selected.getOpportunities({ includeClosed: false });
  assert.equal(mockCalled, true);
});
