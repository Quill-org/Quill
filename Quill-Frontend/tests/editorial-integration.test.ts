import test from "node:test";
import assert from "node:assert/strict";

import { ApiError, createApiClient, isApiError } from "../src/lib/api/index.ts";
import {
  createQuillEditorialClient,
  isAuthorizedEditorialRole,
  toSafeEditorialErrorMessage,
  validateApproveInput,
  validateRevisionFeedbackInput,
} from "../src/lib/editorial/index.ts";
import {
  createQuillWriterClient,
  validateWriterSubmissionNoteInput,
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

test("editorial validation enforces feedback bounds, blocks forbidden fields, and authorizes roles strictly", () => {
  assert.equal(isAuthorizedEditorialRole("reader"), false);
  assert.equal(isAuthorizedEditorialRole("writer"), false);
  assert.equal(isAuthorizedEditorialRole("editor"), true);
  assert.equal(isAuthorizedEditorialRole("admin"), true);

  const shortFeedback = validateRevisionFeedbackInput({
    feedback: "Short",
  });
  assert.equal(shortFeedback.valid, false);
  assert.ok(shortFeedback.fieldErrors.feedback);

  const forbiddenFeedback = validateRevisionFeedbackInput({
    feedback: "Valid feedback length over ten chars.",
    status: "published",
  } as unknown as Parameters<typeof validateRevisionFeedbackInput>[0]);
  assert.equal(forbiddenFeedback.valid, false);

  const validApproval = validateApproveInput({
    feedback: "Strong sourcing and structure.",
    internalNotes: "Ready for Monday homepage dispatch.",
  });
  assert.equal(validApproval.valid, true);

  const validNote = validateWriterSubmissionNoteInput({
    writerNote: "Clarified university grant deadlines.",
  });
  assert.equal(validNote.valid, true);

  const forbiddenNote = validateWriterSubmissionNoteInput({
    writerNote: "Clean note",
    publishedAt: "2026-12-01T00:00:00.000Z",
  } as unknown as Parameters<typeof validateWriterSubmissionNoteInput>[0]);
  assert.equal(forbiddenNote.valid, false);
});

test("writer submit/resubmit and editorial workflow API clients call backend endpoints with credentials: include", async () => {
  const calls: Array<{ url: string; method: string; credentials?: string }> =
    [];

  const sampleSubmission = {
    id: "sub-1",
    slug: "african-research-compacts",
    contentType: "article",
    title: "African Research Compacts 2027",
    summary: "How regional consortia coordinate fellowship grants.",
    bodyMarkdown:
      "## Overview\n\nConsortia streamline fellowship disbursement across campuses.",
    coverImageUrl: null,
    coverImageAlt: null,
    categoryId: null,
    categoryName: "Analysis",
    author: {
      id: "aut-1",
      name: "Adaora Nwosu",
      slug: "adaora-nwosu",
      roleTitle: "Reporter",
      avatarUrl: null,
    },
    writerUser: { id: "usr-writer-1", name: "Adaora Nwosu" },
    assignedReviewer: { id: "usr-editor-1", name: "Managing Editor" },
    region: "Nigeria",
    sourceName: null,
    sourceUrl: null,
    topics: ["Research"],
    tagIds: [],
    tags: [],
    readingTimeMinutes: 3,
    status: "in_review",
    publishedAt: null,
    seoTitle: null,
    seoDescription: null,
    latestReview: {
      id: "edr-1",
      contentId: "sub-1",
      roundNumber: 1,
      status: "in_review",
      writerUserId: "usr-writer-1",
      writerName: "Adaora Nwosu",
      reviewerUserId: "usr-editor-1",
      reviewerName: "Managing Editor",
      approvedByUserId: null,
      approvedByName: null,
      publishedByUserId: null,
      publishedByName: null,
      writerNote: "Ready for desk verification.",
      feedback: null,
      internalNotes: null,
      submittedAt: "2026-12-01T10:00:00.000Z",
      reviewStartedAt: "2026-12-01T11:00:00.000Z",
      reviewedAt: null,
      publishedAt: null,
      createdAt: "2026-12-01T10:00:00.000Z",
      updatedAt: "2026-12-01T11:00:00.000Z",
    },
    reviews: [],
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T11:00:00.000Z",
  };

  const sampleWriterDraft = {
    id: "sub-1",
    slug: "african-research-compacts",
    contentType: "article",
    title: "African Research Compacts 2027",
    summary: "How regional consortia coordinate fellowship grants.",
    bodyMarkdown:
      "## Overview\n\nConsortia streamline fellowship disbursement across campuses.",
    coverImageUrl: null,
    coverImageAlt: null,
    categoryId: null,
    categoryName: "Analysis",
    authorId: "aut-1",
    region: "Nigeria",
    sourceName: null,
    sourceUrl: null,
    topics: ["Research"],
    tagIds: [],
    readingTimeMinutes: 3,
    status: "submitted",
    isEditable: false,
    canDelete: false,
    canSubmit: false,
    canResubmit: false,
    latestReview: {
      id: "edr-1",
      roundNumber: 1,
      status: "submitted",
      writerNote: "Initial draft.",
      feedback: null,
      reviewerName: null,
      submittedAt: "2026-12-01T10:00:00.000Z",
      reviewStartedAt: null,
      reviewedAt: null,
      publishedAt: null,
    },
    reviews: [],
    seoTitle: null,
    seoDescription: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  };

  const http = createApiClient({
    baseUrl: "https://api.quill.test",
    fetchImpl: async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";
      calls.push({ url, method, credentials: init?.credentials });

      if (url.endsWith("/api/v1/writer/drafts/sub-1/submit")) {
        return jsonEnvelope({ draft: sampleWriterDraft });
      }
      if (url.endsWith("/api/v1/writer/drafts/sub-1/resubmit")) {
        return jsonEnvelope({ draft: sampleWriterDraft });
      }
      if (url.includes("/api/v1/editorial/queue")) {
        return jsonEnvelope({
          items: [sampleSubmission],
          pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
          summary: {
            submittedCount: 0,
            inReviewCount: 1,
            revisionRequestedCount: 0,
            approvedCount: 0,
            publishedCount: 0,
            archivedCount: 0,
          },
        });
      }
      if (url.endsWith("/api/v1/editorial/submissions/sub-1/begin-review")) {
        return jsonEnvelope({ submission: sampleSubmission });
      }
      if (url.endsWith("/api/v1/editorial/submissions/sub-1/release")) {
        return jsonEnvelope({
          submission: {
            ...sampleSubmission,
            status: "submitted",
            assignedReviewer: null,
          },
        });
      }
      if (
        url.endsWith("/api/v1/editorial/submissions/sub-1/request-revisions")
      ) {
        return jsonEnvelope({
          submission: { ...sampleSubmission, status: "revision_requested" },
        });
      }
      if (url.endsWith("/api/v1/editorial/submissions/sub-1/approve")) {
        return jsonEnvelope({
          submission: { ...sampleSubmission, status: "approved" },
        });
      }
      if (url.endsWith("/api/v1/editorial/submissions/sub-1/publish")) {
        return jsonEnvelope({
          submission: {
            ...sampleSubmission,
            status: "published",
            publishedAt: "2026-12-01T15:00:00.000Z",
          },
        });
      }
      if (url.endsWith("/api/v1/editorial/submissions/sub-1/archive")) {
        return jsonEnvelope({
          submission: { ...sampleSubmission, status: "archived" },
        });
      }
      return errorEnvelope("NOT_FOUND", "Not found", 404);
    },
  });

  const writer = createQuillWriterClient({
    http,
    resolveDataSource: () => "api",
  });
  const editor = createQuillEditorialClient({
    http,
    resolveDataSource: () => "api",
  });

  const submitted = await writer.submitDraft("sub-1", {
    writerNote: "Initial draft.",
  });
  assert.equal(submitted.status, "submitted");

  const resubmitted = await writer.resubmitDraft("sub-1", {
    writerNote: "Addressed feedback.",
  });
  assert.equal(resubmitted.status, "submitted");

  const queue = await editor.listQueue({ status: "in_review" });
  assert.equal(queue.items.length, 1);
  assert.equal(queue.summary.inReviewCount, 1);

  const claimed = await editor.beginReview("sub-1");
  assert.equal(claimed.status, "in_review");

  const released = await editor.releaseReview("sub-1");
  assert.equal(released.status, "submitted");

  const revised = await editor.requestRevisions("sub-1", {
    feedback: "Add official foundation source links before approval.",
  });
  assert.equal(revised.status, "revision_requested");

  const approved = await editor.approveSubmission("sub-1", {
    feedback: "Verified cleanly.",
  });
  assert.equal(approved.status, "approved");

  const published = await editor.publishSubmission("sub-1");
  assert.equal(published.status, "published");
  assert.ok(published.publishedAt);

  const archived = await editor.archiveSubmission("sub-1");
  assert.equal(archived.status, "archived");

  assert.equal(calls.length, 9);
  assert.ok(calls.every((call) => call.credentials === "include"));
});

test("editorial client rejects malformed payloads, fails closed without mock fallback, and maps safe messages", async () => {
  const errorHttp = createApiClient({
    baseUrl: "https://api.quill.test",
    fetchImpl: async () =>
      errorEnvelope("FORBIDDEN", "You cannot review your own submission.", 403),
  });
  const errorClient = createQuillEditorialClient({
    http: errorHttp,
    resolveDataSource: () => "api",
  });

  await assert.rejects(
    () => errorClient.beginReview("sub-1"),
    (error: unknown) =>
      isApiError(error) &&
      error.status === 403 &&
      toSafeEditorialErrorMessage(error, "begin_review").includes("own submission")
  );

  const malformedHttp = createApiClient({
    baseUrl: "https://api.quill.test",
    fetchImpl: async () => jsonEnvelope({ items: [{ invalid: true }] }),
  });
  const malformedClient = createQuillEditorialClient({
    http: malformedHttp,
    resolveDataSource: () => "api",
  });
  await assert.rejects(
    () => malformedClient.listQueue(),
    (error: unknown) => isApiError(error) && error.code === "INVALID_RESPONSE"
  );

  assert.match(
    toSafeEditorialErrorMessage(
      new ApiError({
        code: "UNAUTHORIZED",
        message: "Expired",
        status: 401,
        url: "/api/v1/editorial/queue",
      }),
      "queue"
    ),
    /sign in/i
  );
});

test("editorial and writer mock clients preserve feedback history and enforce lifecycle rules end to end", async () => {
  // Writers and readers cannot access editorial queue in mock mode
  const deniedEditor = createQuillEditorialClient({
    resolveDataSource: () => "mock",
    getMockActor: () => ({
      authenticated: true,
      role: "writer",
      emailVerified: true,
      userId: "usr-writer-1",
    }),
  });
  await assert.rejects(
    () => deniedEditor.listQueue(),
    (err: unknown) => isApiError(err) && err.status === 403
  );

  // Mock writer edits revision-requested entry and resubmits while preserving Round 1 history
  const writer = createQuillWriterClient({
    resolveDataSource: () => "mock",
    getMockActor: () => ({
      authenticated: true,
      role: "writer",
      emailVerified: true,
      userId: "usr-writer-1",
      name: "Adaora Nwosu",
    }),
    initialMockDrafts: [
      {
        id: "draft-rev-1",
        slug: "stem-fellowships-2027",
        contentType: "guide",
        title: "STEM Fellowships 2027",
        summary: "Updated application deadlines and funding breakdown.",
        bodyMarkdown:
          "## Application Process\n\nComplete the proposal and faculty endorsement.",
        coverImageUrl: null,
        coverImageAlt: null,
        categoryId: null,
        categoryName: null,
        authorId: "mock-author-1",
        region: "Nigeria",
        sourceName: null,
        sourceUrl: null,
        topics: ["Fellowships"],
        tagIds: [],
        readingTimeMinutes: 2,
        status: "revision_requested",
        isEditable: true,
        canDelete: false,
        canSubmit: false,
        canResubmit: true,
        latestReview: {
          id: "rev-round-1",
          roundNumber: 1,
          status: "revision_requested",
          writerNote: "Initial draft",
          feedback: "Include official stipend currency figures.",
          reviewerName: "Managing Editor",
          submittedAt: "2026-11-30T10:00:00.000Z",
          reviewStartedAt: "2026-11-30T11:00:00.000Z",
          reviewedAt: "2026-11-30T12:00:00.000Z",
          publishedAt: null,
        },
        reviews: [
          {
            id: "rev-round-1",
            roundNumber: 1,
            status: "revision_requested",
            writerNote: "Initial draft",
            feedback: "Include official stipend currency figures.",
            reviewerName: "Managing Editor",
            submittedAt: "2026-11-30T10:00:00.000Z",
            reviewStartedAt: "2026-11-30T11:00:00.000Z",
            reviewedAt: "2026-11-30T12:00:00.000Z",
            publishedAt: null,
          },
        ],
        seoTitle: null,
        seoDescription: null,
        createdAt: "2026-11-30T09:00:00.000Z",
        updatedAt: "2026-11-30T12:00:00.000Z",
      },
    ],
  });

  const revisedDraft = await writer.updateDraft("draft-rev-1", {
    title: "STEM Fellowships 2027 (Updated Stipends)",
  });
  assert.equal(revisedDraft.status, "revision_requested");
  assert.equal(revisedDraft.canDelete, false);

  const resubmitted = await writer.resubmitDraft("draft-rev-1", {
    writerNote: "Added official USD stipend details.",
  });
  assert.equal(resubmitted.status, "submitted");
  assert.equal(resubmitted.reviews.length, 2);
  assert.equal(resubmitted.reviews[0].roundNumber, 2);
  assert.equal(
    resubmitted.reviews[1].feedback,
    "Include official stipend currency figures."
  );

  // Mock editor flow: beginReview -> approve -> publish -> archive, blocking unapproved publish
  const editor = createQuillEditorialClient({
    resolveDataSource: () => "mock",
    getMockActor: () => ({
      authenticated: true,
      role: "editor",
      emailVerified: true,
      userId: "usr-editor-1",
      name: "Managing Editor",
    }),
  });

  // Publishing unapproved submission fails with 409 CONFLICT
  await assert.rejects(
    () => editor.publishSubmission("mock-sub-1"),
    (err: unknown) => isApiError(err) && err.status === 409
  );

  const inReview = await editor.beginReview("mock-sub-1");
  assert.equal(inReview.status, "in_review");
  assert.equal(inReview.assignedReviewer?.id, "usr-editor-1");

  const approved = await editor.approveSubmission("mock-sub-1", {
    feedback: "Ready for release.",
  });
  assert.equal(approved.status, "approved");

  const published = await editor.publishSubmission("mock-sub-1");
  assert.equal(published.status, "published");
  assert.ok(published.publishedAt);

  const archived = await editor.archiveSubmission("mock-sub-1");
  assert.equal(archived.status, "archived");
});
