import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

import { hasPermission } from "../src/lib/roles.ts";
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
} from "../src/lib/validation/editorial.ts";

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
    path.resolve(process.cwd(), "src/lib/editorial-route-helpers.ts"),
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
  assert.match(adminContentRoute, /requireStaffApiSession\(request,\s*"admin"\)/);

  // Public provider enforces published status strictly
  const dbProvider = fs.readFileSync(
    path.resolve(process.cwd(), "src/services/providers/databaseProvider.ts"),
    "utf8"
  );
  assert.match(dbProvider, /eq\(contents\.status,\s*"published"\)/);
});
