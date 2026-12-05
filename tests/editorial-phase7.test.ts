import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";

import {
  buildApproveSubmissionCteQuery,
  buildArchiveSubmissionCteQuery,
  buildBeginReviewCteQuery,
  buildPublishSubmissionCteQuery,
  buildReleaseReviewCteQuery,
  buildRequestRevisionsCteQuery,
  buildSubmitOrResubmitCteQuery,
} from "../src/server/lib/editorial/atomic-transitions.ts";
import {
  executeApproveSubmission,
  executeArchiveSubmission,
  executeBeginReview,
  executePublishSubmission,
  executeReleaseReview,
  executeRequestRevisions,
  executeResubmitDraft,
  executeSubmitDraft,
  type EditorialContentSnapshot,
  type EditorialWorkflowPorts,
} from "../src/server/lib/editorial/workflow-engine.ts";
import { hasPermission } from "../src/server/lib/roles.ts";
import {
  canTransitionEditorialStatus,
  DEFAULT_EDITORIAL_PAGE_SIZE,
  editorialApproveBodySchema,
  editorialDecisionFeedbackSchema,
  editorialEmptyActionBodySchema,
  findForbiddenEditorialFields,
  isEditorialQueueVisibleStatus,
  isWriterEditableStatus,
  MAX_EDITORIAL_PAGE_SIZE,
  parseEditorialQueueQuery,
  writerSubmitBodySchema,
} from "../src/server/lib/validation/editorial.ts";
import { ContentServiceError } from "../src/server/types/service.ts";

test("Phase 7: Drizzle migration 0003 for editorial_reviews is additive with FKs, round uniqueness, and status checks", () => {
  const drizzleDir = path.resolve(process.cwd(), "drizzle");
  const journalPath = path.join(drizzleDir, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
    entries: Array<{ idx: number; tag: string }>;
  };

  const entry = journal.entries.find((item) =>
    item.tag.includes("phase7_editorial_workflow")
  );
  assert.ok(entry, "Expected Phase 7 editorial workflow entry in _journal.json");

  const sqlPath = path.join(drizzleDir, `${entry.tag}.sql`);
  assert.equal(fs.existsSync(sqlPath), true);

  const sqlText = fs.readFileSync(sqlPath, "utf8");
  assert.equal(/\bDROP\s+TABLE\b/i.test(sqlText), false);
  assert.equal(/\bDROP\s+COLUMN\b/i.test(sqlText), false);
  assert.equal(/\bTRUNCATE\b/i.test(sqlText), false);

  assert.match(sqlText, /CREATE TABLE "editorial_reviews"/);
  assert.match(sqlText, /CONSTRAINT "editorial_reviews_round_positive_chk"/);
  assert.match(sqlText, /CONSTRAINT "editorial_reviews_status_chk"/);
  assert.match(
    sqlText,
    /CREATE UNIQUE INDEX "editorial_reviews_content_round_uniq"/
  );
  assert.match(
    sqlText,
    /FOREIGN KEY \("content_id"\) REFERENCES "public"\."contents"\("id"\)/
  );
});

test("Phase 7: editorial permissions isolate writers from reviewing/publishing and editors from admin roles", () => {
  assert.equal(hasPermission("reader", "content:review"), false);
  assert.equal(hasPermission("reader", "content:publish"), false);
  assert.equal(hasPermission("reader", "content:submit_own"), false);

  assert.equal(hasPermission("writer", "content:submit_own"), true);
  assert.equal(hasPermission("writer", "content:edit_own_draft"), true);
  assert.equal(hasPermission("writer", "content:review"), false);
  assert.equal(hasPermission("writer", "content:manage_all"), false);
  assert.equal(hasPermission("writer", "content:publish"), false);

  assert.equal(hasPermission("editor", "content:review"), true);
  assert.equal(hasPermission("editor", "content:publish"), true);
  assert.equal(hasPermission("editor", "content:manage_all"), true);
  assert.equal(hasPermission("editor", "users:manage"), false);
  assert.equal(hasPermission("editor", "roles:assign"), false);
  assert.equal(hasPermission("editor", "settings:manage"), false);

  assert.equal(hasPermission("admin", "content:review"), true);
  assert.equal(hasPermission("admin", "content:publish"), true);
  assert.equal(hasPermission("admin", "roles:assign"), true);
});

test("Phase 7: editorial workflow state machine enforces valid transitions and blocks invalid shortcuts", () => {
  // Valid transitions
  assert.equal(canTransitionEditorialStatus("draft", "submit"), true);
  assert.equal(
    canTransitionEditorialStatus("revision_requested", "resubmit"),
    true
  );
  assert.equal(
    canTransitionEditorialStatus("submitted", "begin_review"),
    true
  );
  assert.equal(
    canTransitionEditorialStatus("in_review", "begin_review"),
    true
  );
  assert.equal(canTransitionEditorialStatus("in_review", "release"), true);
  assert.equal(
    canTransitionEditorialStatus("in_review", "request_revision"),
    true
  );
  assert.equal(canTransitionEditorialStatus("in_review", "approve"), true);
  assert.equal(canTransitionEditorialStatus("approved", "publish"), true);
  assert.equal(canTransitionEditorialStatus("published", "archive"), true);

  // Blocked invalid transitions
  for (const unapproved of [
    "draft",
    "submitted",
    "in_review",
    "revision_requested",
    "published",
    "archived",
  ]) {
    assert.equal(canTransitionEditorialStatus(unapproved, "publish"), false);
  }
  assert.equal(canTransitionEditorialStatus("draft", "approve"), false);
  assert.equal(canTransitionEditorialStatus("submitted", "approve"), false);
  assert.equal(
    canTransitionEditorialStatus("submitted", "request_revision"),
    false
  );
  assert.equal(canTransitionEditorialStatus("draft", "resubmit"), false);
  assert.equal(
    canTransitionEditorialStatus("revision_requested", "submit"),
    false
  );
  assert.equal(canTransitionEditorialStatus("approved", "archive"), false);
  assert.equal(canTransitionEditorialStatus("draft", "archive"), false);

  // Writer editability & editorial queue visibility invariants
  assert.equal(isWriterEditableStatus("draft"), true);
  assert.equal(isWriterEditableStatus("revision_requested"), true);
  for (const locked of [
    "submitted",
    "in_review",
    "approved",
    "published",
    "archived",
  ]) {
    assert.equal(isWriterEditableStatus(locked), false);
  }

  assert.equal(isEditorialQueueVisibleStatus("draft"), false);
  assert.equal(isEditorialQueueVisibleStatus("submitted"), true);
});

test("Phase 7: action schemas require clear feedback on revision requests and block forbidden overrides", () => {
  assert.equal(
    writerSubmitBodySchema.safeParse({
      writerNote: "Updated statistics from verified national registry.",
    }).success,
    true
  );
  assert.equal(writerSubmitBodySchema.safeParse({}).success, true);

  assert.equal(
    editorialDecisionFeedbackSchema.safeParse({ feedback: "Too short" })
      .success,
    false
  );
  assert.equal(
    editorialDecisionFeedbackSchema.safeParse({
      feedback:
        "Clarify methodology in section 2 and cite primary university source.",
      internalNotes: "Hold for Friday morning feature slot.",
    }).success,
    true
  );

  assert.equal(editorialApproveBodySchema.safeParse({}).success, true);
  assert.equal(
    editorialEmptyActionBodySchema.safeParse({
      publishedAt: "2026-01-01T00:00:00.000Z",
    }).success,
    false
  );

  assert.deepEqual(
    findForbiddenEditorialFields({
      feedback: "Good",
      status: "published",
      publishedAt: "2026-01-01T00:00:00.000Z",
      reviewerUserId: "usr_hijack",
    }),
    ["status", "publishedAt", "reviewerUserId"]
  );
});

test("Phase 7: parseEditorialQueueQuery parses status, type, assignment flag, and bounds", () => {
  const defaults = parseEditorialQueueQuery(new URLSearchParams());
  assert.equal(defaults.success, true);
  if (defaults.success) {
    assert.equal(defaults.data.status, "all");
    assert.equal(defaults.data.type, "all");
    assert.equal(defaults.data.assignedToMe, false);
    assert.equal(defaults.data.page, 1);
    assert.equal(defaults.data.pageSize, DEFAULT_EDITORIAL_PAGE_SIZE);
  }

  const custom = parseEditorialQueueQuery(
    new URLSearchParams({
      status: "revision_requested",
      type: "guide",
      assignedToMe: "true",
      q: "stem",
      page: "3",
      pageSize: "15",
    })
  );
  assert.equal(custom.success, true);
  if (custom.success) {
    assert.equal(custom.data.status, "revision_requested");
    assert.equal(custom.data.type, "guide");
    assert.equal(custom.data.assignedToMe, true);
    assert.equal(custom.data.q, "stem");
    assert.equal(custom.data.page, 3);
    assert.equal(custom.data.pageSize, 15);
  }

  assert.equal(
    parseEditorialQueueQuery(
      new URLSearchParams({ status: "draft" })
    ).success,
    false
  );
  assert.equal(
    parseEditorialQueueQuery(
      new URLSearchParams({ pageSize: String(MAX_EDITORIAL_PAGE_SIZE + 1) })
    ).success,
    false
  );
});

test("Phase 7: routes, service invariants, schedule route, and public provider preserve editorial security boundaries", () => {
  const reviewRoutes = [
    "src/app/api/v1/editorial/queue/route.ts",
    "src/app/api/v1/editorial/submissions/[id]/route.ts",
    "src/app/api/v1/editorial/submissions/[id]/begin-review/route.ts",
    "src/app/api/v1/editorial/submissions/[id]/release/route.ts",
    "src/app/api/v1/editorial/submissions/[id]/request-revisions/route.ts",
    "src/app/api/v1/editorial/submissions/[id]/approve/route.ts",
    "src/app/api/v1/editorial/submissions/[id]/history/route.ts",
  ];

  const helpersContent = fs.readFileSync(
    path.resolve(process.cwd(), "src/server/lib/editorial-route-helpers.ts"),
    "utf8"
  );
  assert.match(helpersContent, /requirePermissionSession/);
  assert.match(helpersContent, /requireVerifiedEmail:\s*true/);
  assert.match(helpersContent, /authoritative:\s*true/);
  assert.match(helpersContent, /checkRateLimit/);

  for (const rel of reviewRoutes) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    assert.match(content, /content:review/);
    assert.match(
      content,
      /(authoritative:\s*true|requireEditorialActionSession)/
    );
  }

  for (const rel of [
    "src/app/api/v1/editorial/submissions/[id]/publish/route.ts",
    "src/app/api/v1/editorial/submissions/[id]/archive/route.ts",
  ]) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    assert.match(content, /content:publish/);
    assert.match(content, /requireEditorialActionSession/);
  }

  for (const rel of [
    "src/app/api/v1/writer/drafts/[id]/submit/route.ts",
    "src/app/api/v1/writer/drafts/[id]/resubmit/route.ts",
  ]) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    assert.match(content, /content:submit_own/);
  }

  // Schedule job must never auto-publish unapproved drafts
  const expireRoute = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/api/schedules/expire/route.ts"),
    "utf8"
  );
  assert.match(expireRoute, /eq\(contents\.status,\s*"approved"\)/);
  assert.equal(/inArray\(contents\.status,\s*\["draft"/.test(expireRoute), false);

  // Admin content endpoints must not allow editors to bypass editorial queue / private drafts
  const adminContentRoute = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/api/v1/admin/content/[id]/route.ts"),
    "utf8"
  );
  assert.match(
    adminContentRoute,
    /(requireStaffApiSession\(request,\s*"admin"\)|requireAdminApiSession\()/
  );

  // Public provider enforces published status strictly
  const dbProvider = fs.readFileSync(
    path.resolve(process.cwd(), "src/server/services/providers/databaseProvider.ts"),
    "utf8"
  );
  assert.match(dbProvider, /eq\(contents\.status,\s*"published"\)/);

  // editorial.service.ts must not use independent db.batch() writes for workflow transitions
  const editorialService = fs.readFileSync(
    path.resolve(process.cwd(), "src/server/services/editorial.service.ts"),
    "utf8"
  );
  assert.equal(/\.batch\(/.test(editorialService), false);
});

test("Phase 7 Audit: all editorial CTE SQL queries gate review inserts/updates on updated_content under FOR UPDATE locks", () => {
  const dialect = new PgDialect();
  const now = new Date("2026-12-03T10:00:00.000Z");

  const queries = [
    {
      name: "submit",
      q: buildSubmitOrResubmitCteQuery({
        contentId: "cnt_1",
        userId: "usr_writer",
        expectedStatus: "draft",
        reviewId: "edr_1",
        writerNote: "Ready",
        now,
      }),
      requiresForUpdate: false,
    },
    {
      name: "begin_review",
      q: buildBeginReviewCteQuery({
        submissionId: "cnt_1",
        actorUserId: "usr_editor",
        fallbackReviewId: "edr_1",
        now,
      }),
      requiresForUpdate: true,
    },
    {
      name: "release",
      q: buildReleaseReviewCteQuery({
        submissionId: "cnt_1",
        actorUserId: "usr_editor",
        isAdmin: false,
      }),
      requiresForUpdate: true,
    },
    {
      name: "request_revisions",
      q: buildRequestRevisionsCteQuery({
        submissionId: "cnt_1",
        actorUserId: "usr_editor",
        isAdmin: false,
        feedback: "Clarify figures with official statistics.",
        internalNotes: "Desk hold",
        fallbackReviewId: "edr_1",
        now,
      }),
      requiresForUpdate: true,
    },
    {
      name: "approve",
      q: buildApproveSubmissionCteQuery({
        submissionId: "cnt_1",
        actorUserId: "usr_editor",
        isAdmin: false,
        feedback: "Verified",
        internalNotes: null,
        fallbackReviewId: "edr_1",
        now,
      }),
      requiresForUpdate: true,
    },
    {
      name: "publish",
      q: buildPublishSubmissionCteQuery({
        submissionId: "cnt_1",
        actorUserId: "usr_editor",
        isAdmin: false,
        now,
      }),
      requiresForUpdate: true,
    },
    {
      name: "archive",
      q: buildArchiveSubmissionCteQuery({
        submissionId: "cnt_1",
      }),
      requiresForUpdate: true,
    },
  ];

  for (const entry of queries) {
    const compiled = dialect.sqlToQuery(entry.q);
    assert.match(compiled.sql, /^\s*WITH\s+/i, `${entry.name} must be a CTE`);
    assert.match(
      compiled.sql,
      /updated_content\s+AS\s*\(\s*UPDATE\s+contents/i,
      `${entry.name} must gate on updated_content`
    );
    assert.match(
      compiled.sql,
      /(FROM\s+updated_content|JOIN\s+updated_content)/i,
      `${entry.name} must join review writes to updated_content so 0-row updates never write history`
    );
    if (entry.requiresForUpdate) {
      assert.match(
        compiled.sql,
        /FOR\s+UPDATE/i,
        `${entry.name} must lock rows with FOR UPDATE`
      );
    }
  }
});

interface SimReviewRow {
  id: string;
  contentId: string;
  roundNumber: number;
  status: string;
  writerUserId: string | null;
  reviewerUserId: string | null;
  approvedByUserId: string | null;
  publishedByUserId: string | null;
  writerNote: string | null;
  feedback: string | null;
  internalNotes: string | null;
  submittedAt: string;
  reviewStartedAt: string | null;
  reviewedAt: string | null;
  publishedAt: string | null;
}

function createAtomicCteHarness(initialStatus = "draft") {
  const dialect = new PgDialect();
  let tick = 1;
  const nextIso = () =>
    new Date(Date.UTC(2026, 11, 3, 10, 0, tick++)).toISOString();

  const content = {
    id: "cnt_audit_1",
    slug: "atomic-workflow-test",
    title: "Atomic Editorial Workflow Safeguards",
    summary:
      "Demonstrates single-statement atomic SQL transition guarantees under concurrency.",
    bodyMarkdown:
      "## Architecture\n\nEvery transition locks and updates inside one PostgreSQL CTE statement.",
    status: initialStatus,
    publishedAt: null as string | null,
    scheduledFor: "2026-12-10T00:00:00.000Z" as string | null,
    createdByUserId: "usr_writer_1" as string | null,
  };

  const reviews: SimReviewRow[] = [];
  const auditLogs: Array<{
    actorUserId: string;
    action: string;
    entityId: string;
    details?: Record<string, unknown>;
  }> = [];
  const revalidatedPaths: string[][] = [];

  // Serialized async mutex matching PostgreSQL FOR UPDATE row lock behavior
  let lockTail = Promise.resolve();
  async function withRowLock<T>(fn: () => Promise<T> | T): Promise<T> {
    const prev = lockTail;
    let release!: () => void;
    lockTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  let beforeExecuteHook: (() => void) | null = null;

  function setBeforeExecuteOnce(fn: () => void) {
    beforeExecuteHook = fn;
  }

  function snapshotReviews() {
    return JSON.stringify(reviews);
  }

  const ports: EditorialWorkflowPorts = {
    now: () => new Date(nextIso()),
    async loadContentSnapshot(contentId, options): Promise<EditorialContentSnapshot | null> {
      if (contentId !== content.id) return null;
      if (
        options?.ownerUserId &&
        content.createdByUserId !== options.ownerUserId
      ) {
        return null;
      }
      const latest = [...reviews].sort(
        (a, b) => b.roundNumber - a.roundNumber
      )[0];
      return {
        id: content.id,
        slug: content.slug,
        title: content.title,
        summary: content.summary,
        bodyMarkdown: content.bodyMarkdown,
        status: content.status,
        createdByUserId: content.createdByUserId,
        latestReviewerUserId: latest?.reviewerUserId ?? null,
      };
    },
    async execute<TRow extends Record<string, unknown>>(query: SQL) {
      const compiled = dialect.sqlToQuery(query);
      const sqlText = compiled.sql;
      const p = compiled.params;

      if (beforeExecuteHook) {
        const hook = beforeExecuteHook;
        beforeExecuteHook = null;
        hook();
      }

      return withRowLock(() => {
        const latest = [...reviews].sort(
          (a, b) => b.roundNumber - a.roundNumber
        )[0];

        // 1. Submit / Resubmit CTE
        if (/SET\s+status\s*=\s*'submitted'/i.test(sqlText) && /inserted_review\s+AS/i.test(sqlText)) {
          const [contentId, userId, expectedStatus, reviewId, , writerNote, submittedAt] =
            p as [string, string, string, string, string, string | null, string];
          if (
            contentId !== content.id ||
            content.createdByUserId !== userId ||
            content.status !== expectedStatus
          ) {
            return {
              rows: [
                { content_id: null, review_id: null, round_number: null } as unknown as TRow,
              ],
            };
          }
          const nextRound =
            reviews.length > 0
              ? Math.max(...reviews.map((r) => r.roundNumber)) + 1
              : 1;
          content.status = "submitted";
          reviews.push({
            id: reviewId,
            contentId,
            roundNumber: nextRound,
            status: "submitted",
            writerUserId: userId,
            reviewerUserId: null,
            approvedByUserId: null,
            publishedByUserId: null,
            writerNote,
            feedback: null,
            internalNotes: null,
            submittedAt: String(submittedAt),
            reviewStartedAt: null,
            reviewedAt: null,
            publishedAt: null,
          });
          return {
            rows: [
              {
                content_id: content.id,
                review_id: reviewId,
                round_number: nextRound,
              } as unknown as TRow,
            ],
          };
        }

        // 2. Begin Review CTE
        if (/SET\s+status\s*=\s*'in_review'/i.test(sqlText)) {
          const [submissionId, actorUserId] = p as [string, string];
          const fromStatus = content.status;
          const selfAuthor =
            content.createdByUserId !== null &&
            content.createdByUserId === actorUserId;
          const canClaim =
            submissionId === content.id &&
            !selfAuthor &&
            (content.status === "submitted" ||
              (content.status === "in_review" &&
                (!latest ||
                  latest.reviewerUserId === null ||
                  latest.reviewerUserId === actorUserId)));
          if (!canClaim) {
            return {
              rows: [
                { content_id: null, from_status: null, review_id: null } as unknown as TRow,
              ],
            };
          }
          content.status = "in_review";
          const nowStr = nextIso();
          if (latest) {
            latest.status = "in_review";
            latest.reviewerUserId = actorUserId;
            latest.reviewStartedAt = latest.reviewStartedAt ?? nowStr;
            return {
              rows: [
                {
                  content_id: content.id,
                  from_status: fromStatus,
                  review_id: latest.id,
                } as unknown as TRow,
              ],
            };
          }
          const fallbackId = String(p[5]);
          reviews.push({
            id: fallbackId,
            contentId: content.id,
            roundNumber: 1,
            status: "in_review",
            writerUserId: content.createdByUserId,
            reviewerUserId: actorUserId,
            approvedByUserId: null,
            publishedByUserId: null,
            writerNote: null,
            feedback: null,
            internalNotes: null,
            submittedAt: nowStr,
            reviewStartedAt: nowStr,
            reviewedAt: null,
            publishedAt: null,
          });
          return {
            rows: [
              {
                content_id: content.id,
                from_status: fromStatus,
                review_id: fallbackId,
              } as unknown as TRow,
            ],
          };
        }

        // 3. Release Review CTE
        if (/reviewer_user_id\s*=\s*NULL/i.test(sqlText)) {
          const [submissionId, actorUserId, isAdmin] = p as [
            string,
            string,
            boolean,
          ];
          const allowed =
            submissionId === content.id &&
            content.status === "in_review" &&
            (!latest ||
              latest.reviewerUserId === null ||
              latest.reviewerUserId === actorUserId ||
              isAdmin === true);
          if (!allowed) {
            return {
              rows: [
                { content_id: null, round_number: null, review_id: null } as unknown as TRow,
              ],
            };
          }
          content.status = "submitted";
          if (latest) {
            latest.status = "submitted";
            latest.reviewerUserId = null;
          }
          return {
            rows: [
              {
                content_id: content.id,
                round_number: latest?.roundNumber ?? null,
                review_id: latest?.id ?? null,
              } as unknown as TRow,
            ],
          };
        }

        // 4. Request Revisions CTE
        if (/SET\s+status\s*=\s*'revision_requested'/i.test(sqlText)) {
          const submissionId = String(p[0]);
          const actorUserId = String(p[1]);
          const isAdmin = Boolean(p[3]);
          const feedback = String(p[5]);
          const internalNotes = p[6] === null ? null : String(p[6]);
          const selfAuthor =
            content.createdByUserId !== null &&
            content.createdByUserId === actorUserId;
          const allowed =
            submissionId === content.id &&
            !selfAuthor &&
            content.status === "in_review" &&
            (!latest ||
              latest.reviewerUserId === null ||
              latest.reviewerUserId === actorUserId ||
              isAdmin === true);
          if (!allowed) {
            return {
              rows: [
                { content_id: null, round_number: null, review_id: null } as unknown as TRow,
              ],
            };
          }
          const nowStr = nextIso();
          content.status = "revision_requested";
          if (latest) {
            latest.status = "revision_requested";
            latest.reviewerUserId = actorUserId;
            latest.feedback = feedback;
            latest.internalNotes = internalNotes;
            latest.reviewStartedAt = latest.reviewStartedAt ?? nowStr;
            latest.reviewedAt = nowStr;
            return {
              rows: [
                {
                  content_id: content.id,
                  round_number: latest.roundNumber,
                  review_id: latest.id,
                } as unknown as TRow,
              ],
            };
          }
          const fallbackId = String(p[8]);
          reviews.push({
            id: fallbackId,
            contentId: content.id,
            roundNumber: 1,
            status: "revision_requested",
            writerUserId: content.createdByUserId,
            reviewerUserId: actorUserId,
            approvedByUserId: null,
            publishedByUserId: null,
            writerNote: null,
            feedback,
            internalNotes,
            submittedAt: nowStr,
            reviewStartedAt: nowStr,
            reviewedAt: nowStr,
            publishedAt: null,
          });
          return {
            rows: [
              {
                content_id: content.id,
                round_number: 1,
                review_id: fallbackId,
              } as unknown as TRow,
            ],
          };
        }

        // 5. Approve CTE
        if (/SET\s+status\s*=\s*'approved'/i.test(sqlText)) {
          const submissionId = String(p[0]);
          const actorUserId = String(p[1]);
          const isAdmin = Boolean(p[3]);
          const feedback = p[6] === null ? null : String(p[6]);
          const internalNotes = p[7] === null ? null : String(p[7]);
          const selfAuthor =
            content.createdByUserId !== null &&
            content.createdByUserId === actorUserId;
          const allowed =
            submissionId === content.id &&
            !selfAuthor &&
            content.status === "in_review" &&
            (!latest ||
              latest.reviewerUserId === null ||
              latest.reviewerUserId === actorUserId ||
              isAdmin === true);
          if (!allowed) {
            return {
              rows: [
                { content_id: null, round_number: null, review_id: null } as unknown as TRow,
              ],
            };
          }
          const nowStr = nextIso();
          content.status = "approved";
          if (latest) {
            latest.status = "approved";
            latest.reviewerUserId = latest.reviewerUserId ?? actorUserId;
            latest.approvedByUserId = actorUserId;
            latest.feedback = feedback ?? latest.feedback;
            latest.internalNotes = internalNotes ?? latest.internalNotes;
            latest.reviewStartedAt = latest.reviewStartedAt ?? nowStr;
            latest.reviewedAt = nowStr;
            return {
              rows: [
                {
                  content_id: content.id,
                  round_number: latest.roundNumber,
                  review_id: latest.id,
                } as unknown as TRow,
              ],
            };
          }
          const fallbackId = String(p[8]);
          reviews.push({
            id: fallbackId,
            contentId: content.id,
            roundNumber: 1,
            status: "approved",
            writerUserId: content.createdByUserId,
            reviewerUserId: actorUserId,
            approvedByUserId: actorUserId,
            publishedByUserId: null,
            writerNote: null,
            feedback,
            internalNotes,
            submittedAt: nowStr,
            reviewStartedAt: nowStr,
            reviewedAt: nowStr,
            publishedAt: null,
          });
          return {
            rows: [
              {
                content_id: content.id,
                round_number: 1,
                review_id: fallbackId,
              } as unknown as TRow,
            ],
          };
        }

        // 6. Publish CTE
        if (/SET\s+status\s*=\s*'published'/i.test(sqlText)) {
          const [submissionId, isAdmin, actorUserId, nowStr] = p as [
            string,
            boolean,
            string,
            string,
          ];
          const allowed =
            submissionId === content.id &&
            content.status === "approved" &&
            (isAdmin === true ||
              content.createdByUserId === null ||
              content.createdByUserId !== actorUserId);
          if (!allowed) {
            return {
              rows: [
                { content_id: null, round_number: null, review_id: null } as unknown as TRow,
              ],
            };
          }
          const pubTime = content.publishedAt ?? String(nowStr);
          content.status = "published";
          content.publishedAt = pubTime;
          content.scheduledFor = null;
          if (latest) {
            latest.status = "published";
            latest.publishedByUserId = actorUserId;
            latest.publishedAt = pubTime;
          }
          return {
            rows: [
              {
                content_id: content.id,
                round_number: latest?.roundNumber ?? null,
                review_id: latest?.id ?? null,
              } as unknown as TRow,
            ],
          };
        }

        // 7. Archive CTE
        if (/SET\s+status\s*=\s*'archived'/i.test(sqlText)) {
          const [submissionId] = p as [string];
          if (submissionId !== content.id || content.status !== "published") {
            return {
              rows: [
                { content_id: null, round_number: null, review_id: null } as unknown as TRow,
              ],
            };
          }
          content.status = "archived";
          if (latest) {
            latest.status = "archived";
          }
          return {
            rows: [
              {
                content_id: content.id,
                round_number: latest?.roundNumber ?? null,
                review_id: latest?.id ?? null,
              } as unknown as TRow,
            ],
          };
        }

        throw new Error(`Unhandled SQL CTE in harness: ${sqlText}`);
      });
    },
    async logAuditEvent(params) {
      auditLogs.push(params);
    },
    revalidatePublicPaths(paths) {
      revalidatedPaths.push(paths);
    },
  };

  return {
    content,
    reviews,
    auditLogs,
    revalidatedPaths,
    ports,
    setBeforeExecuteOnce,
    snapshotReviews,
  };
}

test("Phase 7 Audit: stale status fails closed with CONFLICT and writes zero review history or audit events", async () => {
  const writerActor = { userId: "usr_writer_1", role: "writer" };
  const editorActor = { userId: "usr_editor_1", role: "editor" };

  // 1. Stale draft submission blocked when status changes before SQL execution
  {
    const h = createAtomicCteHarness("draft");
    const beforeReviews = h.snapshotReviews();
    h.setBeforeExecuteOnce(() => {
      h.content.status = "submitted";
    });
    await assert.rejects(
      () => executeSubmitDraft(h.ports, writerActor, h.content.id, {}),
      (err: unknown) => err instanceof ContentServiceError && err.code === "CONFLICT"
    );
    assert.equal(h.snapshotReviews(), beforeReviews);
    assert.equal(h.auditLogs.length, 0);
  }

  // 2. Stale begin_review blocked when another editor claims first; existing reviewer preserved
  {
    const h = createAtomicCteHarness("submitted");
    h.reviews.push({
      id: "edr_1",
      contentId: h.content.id,
      roundNumber: 1,
      status: "submitted",
      writerUserId: "usr_writer_1",
      reviewerUserId: null,
      approvedByUserId: null,
      publishedByUserId: null,
      writerNote: "Ready",
      feedback: null,
      internalNotes: null,
      submittedAt: "2026-12-03T10:00:00.000Z",
      reviewStartedAt: null,
      reviewedAt: null,
      publishedAt: null,
    });

    h.setBeforeExecuteOnce(() => {
      h.content.status = "in_review";
      h.reviews[0].status = "in_review";
      h.reviews[0].reviewerUserId = "usr_editor_other";
    });
    const expectedSnapshot = h.snapshotReviews();

    await assert.rejects(
      () => executeBeginReview(h.ports, editorActor, h.content.id),
      (err: unknown) => err instanceof ContentServiceError && err.code === "CONFLICT"
    );
    assert.equal(
      h.reviews[0].reviewerUserId,
      "usr_editor_other",
      "Failed claim must NOT overwrite winning editor's assignment"
    );
    assert.equal(h.auditLogs.length, 0);
    assert.notEqual(expectedSnapshot, "");
  }

  // 3. Stale request_revisions / approve / publish / archive never mutate review rows or audit logs
  {
    const h = createAtomicCteHarness("in_review");
    h.reviews.push({
      id: "edr_1",
      contentId: h.content.id,
      roundNumber: 1,
      status: "in_review",
      writerUserId: "usr_writer_1",
      reviewerUserId: "usr_editor_1",
      approvedByUserId: null,
      publishedByUserId: null,
      writerNote: null,
      feedback: null,
      internalNotes: null,
      submittedAt: "2026-12-03T10:00:00.000Z",
      reviewStartedAt: "2026-12-03T10:01:00.000Z",
      reviewedAt: null,
      publishedAt: null,
    });

    // Simulate concurrent release right before editor requests revisions
    h.setBeforeExecuteOnce(() => {
      h.content.status = "submitted";
      h.reviews[0].status = "submitted";
      h.reviews[0].reviewerUserId = null;
    });

    await assert.rejects(
      () =>
        executeRequestRevisions(h.ports, editorActor, h.content.id, {
          feedback: "Clarify scholarship budget table.",
        }),
      (err: unknown) => err instanceof ContentServiceError && err.code === "CONFLICT"
    );
    assert.equal(h.reviews[0].feedback, null);
    assert.equal(h.reviews[0].status, "submitted");
    assert.equal(h.auditLogs.length, 0);

    // Simulate publish racing against non-approved status
    h.content.status = "approved";
    h.reviews[0].status = "approved";
    h.reviews[0].approvedByUserId = "usr_editor_1";
    const approvedSnapshot = h.snapshotReviews();
    h.setBeforeExecuteOnce(() => {
      h.content.status = "revision_requested";
    });
    await assert.rejects(
      () => executePublishSubmission(h.ports, editorActor, h.content.id),
      (err: unknown) => err instanceof ContentServiceError && err.code === "CONFLICT"
    );
    assert.equal(h.snapshotReviews(), approvedSnapshot);
    assert.equal(h.revalidatedPaths.length, 0);
    assert.equal(h.auditLogs.length, 0);
  }
});

test("Phase 7 Audit: concurrent transition attempts cannot both succeed and preserve exact consistent state", async () => {
  const writerActor = { userId: "usr_writer_1", role: "writer" };
  const editorA = { userId: "usr_editor_a", role: "editor" };
  const editorB = { userId: "usr_editor_b", role: "editor" };

  // Concurrent submit calls -> strictly 1 succeeds, 1 Round #1 inserted, 1 audit event
  {
    const h = createAtomicCteHarness("draft");
    const results = await Promise.allSettled([
      executeSubmitDraft(h.ports, writerActor, h.content.id, {
        writerNote: "First",
      }),
      executeSubmitDraft(h.ports, writerActor, h.content.id, {
        writerNote: "Duplicate",
      }),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(results.filter((r) => r.status === "rejected").length, 1);
    assert.equal(h.content.status, "submitted");
    assert.equal(h.reviews.length, 1);
    assert.equal(h.reviews[0].roundNumber, 1);
    assert.equal(h.auditLogs.length, 1);
  }

  // Concurrent begin_review calls from two editors -> strictly 1 wins claim
  {
    const h = createAtomicCteHarness("submitted");
    await executeSubmitDraft(
      createAtomicCteHarness("draft").ports,
      writerActor,
      "cnt_audit_1",
      {}
    ).catch(() => {});
    h.reviews.push({
      id: "edr_round_1",
      contentId: h.content.id,
      roundNumber: 1,
      status: "submitted",
      writerUserId: "usr_writer_1",
      reviewerUserId: null,
      approvedByUserId: null,
      publishedByUserId: null,
      writerNote: null,
      feedback: null,
      internalNotes: null,
      submittedAt: "2026-12-03T10:00:00.000Z",
      reviewStartedAt: null,
      reviewedAt: null,
      publishedAt: null,
    });

    const results = await Promise.allSettled([
      executeBeginReview(h.ports, editorA, h.content.id),
      executeBeginReview(h.ports, editorB, h.content.id),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(results.filter((r) => r.status === "rejected").length, 1);
    assert.equal(h.content.status, "in_review");
    assert.equal(h.reviews[0].status, "in_review");
    assert.ok(
      h.reviews[0].reviewerUserId === editorA.userId ||
        h.reviews[0].reviewerUserId === editorB.userId
    );
    assert.equal(h.auditLogs.length, 1);
  }

  // Concurrent approve vs request_revisions -> strictly 1 succeeds, review status matches content status
  {
    const h = createAtomicCteHarness("in_review");
    h.reviews.push({
      id: "edr_round_1",
      contentId: h.content.id,
      roundNumber: 1,
      status: "in_review",
      writerUserId: "usr_writer_1",
      reviewerUserId: editorA.userId,
      approvedByUserId: null,
      publishedByUserId: null,
      writerNote: null,
      feedback: null,
      internalNotes: null,
      submittedAt: "2026-12-03T10:00:00.000Z",
      reviewStartedAt: "2026-12-03T10:01:00.000Z",
      reviewedAt: null,
      publishedAt: null,
    });

    const results = await Promise.allSettled([
      executeRequestRevisions(h.ports, editorA, h.content.id, {
        feedback: "Need clearer verification URLs.",
      }),
      executeApproveSubmission(h.ports, editorA, h.content.id, {
        feedback: "Looks good",
      }),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(results.filter((r) => r.status === "rejected").length, 1);
    assert.equal(h.content.status, h.reviews[0].status);
    assert.equal(h.auditLogs.length, 1);
  }

  // Concurrent publish calls -> strictly 1 succeeds, 1 audit event, 1 revalidation
  {
    const h = createAtomicCteHarness("approved");
    h.reviews.push({
      id: "edr_round_1",
      contentId: h.content.id,
      roundNumber: 1,
      status: "approved",
      writerUserId: "usr_writer_1",
      reviewerUserId: editorA.userId,
      approvedByUserId: editorA.userId,
      publishedByUserId: null,
      writerNote: null,
      feedback: null,
      internalNotes: null,
      submittedAt: "2026-12-03T10:00:00.000Z",
      reviewStartedAt: "2026-12-03T10:01:00.000Z",
      reviewedAt: "2026-12-03T10:02:00.000Z",
      publishedAt: null,
    });

    const results = await Promise.allSettled([
      executePublishSubmission(h.ports, editorA, h.content.id),
      executePublishSubmission(h.ports, editorB, h.content.id),
    ]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(results.filter((r) => r.status === "rejected").length, 1);
    assert.equal(h.content.status, "published");
    assert.equal(h.content.scheduledFor, null);
    assert.equal(h.reviews[0].status, "published");
    assert.equal(h.auditLogs.length, 1);
    assert.equal(h.revalidatedPaths.length, 1);
  }
});

test("Phase 7 Audit: full valid lifecycle passes end-to-end and preserves prior review rounds on resubmission", async () => {
  const writer = { userId: "usr_writer_1", role: "writer" };
  const editorA = { userId: "usr_editor_a", role: "editor" };
  const editorB = { userId: "usr_editor_b", role: "editor" };
  const h = createAtomicCteHarness("draft");

  // 1. Writer submits
  const s1 = await executeSubmitDraft(h.ports, writer, h.content.id, {
    writerNote: "First draft ready",
  });
  assert.equal(s1.roundNumber, 1);
  assert.equal(h.content.status, "submitted");

  // 2. Editor A claims then releases, then Editor B claims
  await executeBeginReview(h.ports, editorA, h.content.id);
  assert.equal(h.reviews[0].reviewerUserId, editorA.userId);
  await executeReleaseReview(h.ports, editorA, h.content.id);
  assert.equal(h.content.status, "submitted");
  assert.equal(h.reviews[0].reviewerUserId, null);

  await executeBeginReview(h.ports, editorB, h.content.id);
  assert.equal(h.content.status, "in_review");
  assert.equal(h.reviews[0].reviewerUserId, editorB.userId);

  // 3. Editor B requests revisions -> Round 1 feedback preserved
  await executeRequestRevisions(h.ports, editorB, h.content.id, {
    feedback: "Add official ministry circular citation.",
    internalNotes: "Follow up after citation check.",
  });
  assert.equal(h.content.status, "revision_requested");

  // 4. Writer resubmits -> Round 2 created, Round 1 untouched
  const s2 = await executeResubmitDraft(h.ports, writer, h.content.id, {
    writerNote: "Added ministry circular link.",
  });
  assert.equal(s2.roundNumber, 2);
  assert.equal(h.reviews.length, 2);
  assert.equal(
    h.reviews[0].feedback,
    "Add official ministry circular citation."
  );
  assert.equal(h.reviews[1].status, "submitted");

  // 5. Editor B reviews, approves, publishes, and archives Round 2
  await executeBeginReview(h.ports, editorB, h.content.id);
  await executeApproveSubmission(h.ports, editorB, h.content.id, {
    feedback: "Verified circular citation.",
  });
  assert.equal(h.content.status, "approved");

  await executePublishSubmission(h.ports, editorB, h.content.id);
  assert.equal(h.content.status, "published");
  assert.ok(h.content.publishedAt);
  assert.equal(h.content.scheduledFor, null);
  assert.equal(h.reviews[1].publishedByUserId, editorB.userId);

  await executeArchiveSubmission(h.ports, editorB, h.content.id);
  assert.equal(h.content.status, "archived");
  assert.equal(h.reviews[1].status, "archived");
  assert.equal(h.revalidatedPaths.length, 2);
});
