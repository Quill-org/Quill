import test from "node:test";
import assert from "node:assert/strict";

import { ApiError, createApiClient, isApiError } from "../src/lib/api/index.ts";
import {
  createQuillWriterClient,
  deriveDraftSlug,
  toSafeWriterErrorMessage,
  validateSafeMarkdownClient,
  validateWriterDraftCreateInput,
  validateWriterDraftUpdateInput,
  validateWriterProfileInput,
} from "../src/lib/writer/index.ts";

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

test("writer validation rejects unsafe Markdown, bad URLs, forbidden workflow overrides, and derives slugs", () => {
  assert.equal(
    deriveDraftSlug("Nigeria's Research Grants 2026: A New Horizon!"),
    "nigerias-research-grants-2026-a-new-horizon"
  );

  assert.equal(
    validateSafeMarkdownClient(
      "## Safe Heading\n\nParagraph with [source](https://quill.org/post)."
    ).valid,
    true
  );
  assert.equal(
    validateSafeMarkdownClient("Paragraph with <script>alert(1)</script>")
      .valid,
    false
  );
  assert.equal(
    validateSafeMarkdownClient("Bad link [click](javascript:alert(1))").valid,
    false
  );

  const forbiddenDraft = validateWriterDraftCreateInput({
    title: "Attempt Status Injection",
    contentType: "article",
    summary: "Summary with enough length for validation.",
    bodyMarkdown: "Markdown body long enough to satisfy minimum requirement.",
    status: "published",
  } as unknown as Parameters<typeof validateWriterDraftCreateInput>[0]);
  assert.equal(forbiddenDraft.valid, false);
  assert.match(forbiddenDraft.message || "", /Unsupported fields/i);

  const emptyUpdate = validateWriterDraftUpdateInput({});
  assert.equal(emptyUpdate.valid, false);

  const badProfile = validateWriterProfileInput({
    name: "A",
    avatarUrl: "javascript:alert(1)",
  });
  assert.equal(badProfile.valid, false);
  assert.ok(badProfile.fieldErrors.name);
  assert.ok(badProfile.fieldErrors.avatarUrl);
});

test("writer client sends credentials: include for profile and draft CRUD in API mode without fallback to mock", async () => {
  const calls: Array<{ url: string; method: string; credentials?: string }> =
    [];

  const sampleProfile = {
    id: "auth-1",
    name: "Chidi Okafor",
    slug: "chidi-okafor",
    roleTitle: "Education Editor",
    bio: "Covers science policy and fellowships.",
    avatarUrl: null,
    createdAt: "2026-12-01T10:00:00.000Z",
  };

  const sampleDraft = {
    id: "draft-1",
    slug: "graduate-research-brief",
    contentType: "guide",
    title: "Graduate Research Brief",
    summary: "Practical handbook for graduate applicants across Africa.",
    bodyMarkdown:
      "## Introduction\n\nPrepare concise research proposals and faculty outreach.",
    coverImageUrl: null,
    coverImageAlt: null,
    categoryId: null,
    categoryName: null,
    authorId: "auth-1",
    region: "Nigeria",
    sourceName: null,
    sourceUrl: null,
    topics: ["Research"],
    tagIds: [],
    readingTimeMinutes: 1,
    status: "draft",
    isEditable: true,
    seoTitle: null,
    seoDescription: null,
    createdAt: "2026-12-01T10:05:00.000Z",
    updatedAt: "2026-12-01T10:05:00.000Z",
  };

  const http = createApiClient({
    baseUrl: "https://api.quill.test",
    fetchImpl: async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      calls.push({ url, method, credentials: init?.credentials });

      if (url.endsWith("/api/v1/writer/profile") && method === "GET") {
        return jsonEnvelope({ profile: sampleProfile });
      }
      if (url.includes("/api/v1/writer/drafts?") && method === "GET") {
        return jsonEnvelope({
          items: [sampleDraft],
          pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
          summary: { totalCount: 1, draftCount: 1 },
        });
      }
      if (url.endsWith("/api/v1/writer/drafts") && method === "POST") {
        return jsonEnvelope({ draft: sampleDraft }, 201);
      }
      if (url.endsWith("/api/v1/writer/drafts/draft-1") && method === "PATCH") {
        return jsonEnvelope({
          draft: { ...sampleDraft, title: "Updated Research Brief" },
        });
      }
      if (
        url.endsWith("/api/v1/writer/drafts/draft-1") &&
        method === "DELETE"
      ) {
        return jsonEnvelope({ deleted: true, id: "draft-1" });
      }
      return errorEnvelope("NOT_FOUND", "Not found", 404);
    },
  });

  const client = createQuillWriterClient({
    http,
    resolveDataSource: () => "api",
  });

  const profile = await client.getProfile();
  assert.equal(profile.slug, "chidi-okafor");

  const list = await client.listDrafts({ type: "guide", status: "draft" });
  assert.equal(list.items.length, 1);
  assert.equal(list.summary.draftCount, 1);

  const created = await client.createDraft({
    title: "Graduate Research Brief",
    contentType: "guide",
    summary: "Practical handbook for graduate applicants across Africa.",
    bodyMarkdown:
      "## Introduction\n\nPrepare concise research proposals and faculty outreach.",
    topics: ["Research"],
    tagIds: [],
  });
  assert.equal(created.status, "draft");

  const updated = await client.updateDraft("draft-1", {
    title: "Updated Research Brief",
  });
  assert.equal(updated.title, "Updated Research Brief");

  const deleted = await client.deleteDraft("draft-1");
  assert.equal(deleted.deleted, true);

  assert.equal(calls.length, 5);
  assert.ok(calls.every((call) => call.credentials === "include"));
});

test("writer client rejects malformed responses, surfaces backend 403/409/429 cleanly without mock fallback, and maps safe errors", async () => {
  const forbiddenHttp = createApiClient({
    baseUrl: "https://api.quill.test",
    fetchImpl: async () =>
      errorEnvelope("FORBIDDEN", "Insufficient permissions.", 403),
  });

  const forbiddenClient = createQuillWriterClient({
    http: forbiddenHttp,
    resolveDataSource: () => "api",
  });

  await assert.rejects(
    () => forbiddenClient.listDrafts(),
    (error: unknown) => isApiError(error) && error.status === 403
  );

  const malformedHttp = createApiClient({
    baseUrl: "https://api.quill.test",
    fetchImpl: async () => jsonEnvelope({ items: [{ unexpected: true }] }),
  });
  const malformedClient = createQuillWriterClient({
    http: malformedHttp,
    resolveDataSource: () => "api",
  });
  await assert.rejects(
    () => malformedClient.listDrafts(),
    (error: unknown) => isApiError(error) && error.code === "INVALID_RESPONSE"
  );

  assert.match(
    toSafeWriterErrorMessage(
      new ApiError({
        code: "CONFLICT",
        message: "Another entry uses that slug.",
        status: 409,
        url: "/api/v1/writer/drafts",
      }),
      "save"
    ),
    /slug/i
  );
  assert.match(
    toSafeWriterErrorMessage(
      new ApiError({
        code: "RATE_LIMITED",
        message: "Too many requests",
        status: 429,
        url: "/api/v1/writer/drafts",
      }),
      "save"
    ),
    /wait a moment/i
  );
});

test("writer client enforces role and email verification in mock mode and manages isolated drafts", async () => {
  const readerClient = createQuillWriterClient({
    resolveDataSource: () => "mock",
    getMockActor: () => ({
      authenticated: true,
      role: "reader",
      emailVerified: true,
    }),
  });
  await assert.rejects(
    () => readerClient.listDrafts(),
    (error: unknown) => isApiError(error) && error.status === 403
  );

  const writer = createQuillWriterClient({
    resolveDataSource: () => "mock",
    getMockActor: () => ({
      authenticated: true,
      role: "writer",
      emailVerified: true,
      userId: "usr-writer-1",
      name: "Adaora Nwosu",
    }),
  });

  const profile = await writer.getProfile();
  assert.equal(profile.isMockPreview, true);
  assert.equal(profile.name, "Adaora Nwosu");

  const draft = await writer.createDraft({
    title: "Mock Mode Editorial Essay",
    contentType: "article",
    summary: "Preview essay saved cleanly inside isolated mock store.",
    bodyMarkdown:
      "## Field Notes\n\nObserving emerging research hubs with [verified link](https://quill.org).",
    topics: ["Policy"],
    tagIds: [],
  });
  assert.equal(draft.status, "draft");
  assert.equal(draft.isEditable, true);

  const fetched = await writer.getDraft(draft.id);
  assert.equal(fetched.slug, "mock-mode-editorial-essay");

  const deleted = await writer.deleteDraft(draft.id);
  assert.equal(deleted.deleted, true);

  const empty = await writer.listDrafts();
  assert.equal(empty.items.length, 0);
});
