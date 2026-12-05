import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

import { hasPermission } from "../src/server/lib/roles.ts";
import {
  DEFAULT_WRITER_PAGE_SIZE,
  findForbiddenFields,
  FORBIDDEN_WRITER_DRAFT_FIELDS,
  FORBIDDEN_WRITER_PROFILE_FIELDS,
  MAX_WRITER_PAGE_SIZE,
  parseWriterDraftListQuery,
  WRITER_CONTENT_TYPES,
  writerDraftCreateSchema,
  writerDraftUpdateSchema,
  writerProfileUpdateSchema,
} from "../src/server/lib/validation/writer.ts";

test("Phase 6: Drizzle migration 0002 for writer-author link is additive and enforces 1:1 uniqueness", () => {
  const drizzleDir = path.resolve(process.cwd(), "drizzle");
  const journalPath = path.join(drizzleDir, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
    entries: Array<{ idx: number; tag: string }>;
  };

  const writerEntry = journal.entries.find((entry) =>
    entry.tag.includes("writer")
  );
  assert.ok(
    writerEntry,
    "Expected Phase 6 writer migration entry in _journal.json"
  );

  const sqlPath = path.join(drizzleDir, `${writerEntry.tag}.sql`);
  assert.equal(fs.existsSync(sqlPath), true);

  const sqlText = fs.readFileSync(sqlPath, "utf8");
  assert.equal(/\bDROP\s+TABLE\b/i.test(sqlText), false);
  assert.equal(/\bDROP\s+COLUMN\b/i.test(sqlText), false);
  assert.equal(/\bTRUNCATE\b/i.test(sqlText), false);
  assert.match(sqlText, /CREATE UNIQUE INDEX "authors_user_id_uniq"/);
});

test("Phase 6: role permission matrix allows writer/editor/admin draft access and denies readers and staff publishing", () => {
  assert.equal(hasPermission("reader", "content:edit_own_draft"), false);
  assert.equal(hasPermission("reader", "content:submit_own"), false);

  for (const role of ["writer", "editor", "admin"] as const) {
    assert.equal(hasPermission(role, "content:edit_own_draft"), true);
    assert.equal(hasPermission(role, "content:submit_own"), true);
  }

  assert.equal(hasPermission("writer", "content:publish"), false);
  assert.equal(hasPermission("writer", "content:manage_all"), false);
  assert.equal(hasPermission("writer", "users:manage"), false);
  assert.equal(hasPermission("writer", "roles:assign"), false);
});

test("Phase 6: writerDraftCreateSchema accepts editorial formats and rejects unsafe Markdown and forbidden fields", () => {
  for (const contentType of WRITER_CONTENT_TYPES) {
    const parsed = writerDraftCreateSchema.safeParse({
      title: `Valid ${contentType} Headline`,
      contentType,
      summary:
        "Clear factual editorial summary spanning more than ten characters.",
      bodyMarkdown:
        "## Overview\n\nDetailed reporting with a [verified link](https://quill.org/guide).",
      topics: ["Higher Education"],
      tagIds: [],
    });
    assert.equal(parsed.success, true);
  }

  // Opportunity is not an author-draft format in writer workspace
  assert.equal(
    writerDraftCreateSchema.safeParse({
      title: "Invalid Format",
      contentType: "opportunity",
      summary: "Summary long enough to satisfy minimum length.",
      bodyMarkdown: "Body text long enough to satisfy minimum length.",
    }).success,
    false
  );

  // Raw HTML and javascript: links rejected
  assert.equal(
    writerDraftCreateSchema.safeParse({
      title: "Unsafe HTML",
      contentType: "article",
      summary: "Summary long enough to satisfy minimum length.",
      bodyMarkdown:
        "Paragraph with <script>alert(1)</script> embedded inside markdown.",
    }).success,
    false
  );
  assert.equal(
    writerDraftCreateSchema.safeParse({
      title: "Unsafe JS URL",
      contentType: "article",
      summary: "Summary long enough to satisfy minimum length.",
      bodyMarkdown:
        "Paragraph with [click here](javascript:alert(1)) link scheme.",
    }).success,
    false
  );

  // Strict schema and forbidden field scanner block workflow/ownership overrides
  const attemptedOverride = {
    title: "Publishing Attempt",
    contentType: "article",
    summary: "Summary long enough to satisfy minimum length.",
    bodyMarkdown: "Body text long enough to satisfy minimum length.",
    status: "published",
    publishedAt: "2026-01-01T00:00:00.000Z",
    placements: ["hero"],
    createdByUserId: "other-user",
  };
  assert.deepEqual(
    findForbiddenFields(attemptedOverride, FORBIDDEN_WRITER_DRAFT_FIELDS),
    ["status", "publishedAt", "placements", "createdByUserId"]
  );
  assert.equal(writerDraftCreateSchema.safeParse(attemptedOverride).success, false);
});

test("Phase 6: writerDraftUpdateSchema and writerProfileUpdateSchema reject empty updates, bad URLs, and forbidden fields", () => {
  assert.equal(writerDraftUpdateSchema.safeParse({}).success, false);
  assert.equal(
    writerDraftUpdateSchema.safeParse({
      title: "Updated Draft Headline",
      coverImageUrl: "javascript:alert(1)",
    }).success,
    false
  );
  assert.equal(
    writerDraftUpdateSchema.safeParse({
      title: "Updated Draft Headline",
      coverImageUrl: "https://cdn.quill.org/cover.jpg",
    }).success,
    true
  );

  assert.equal(writerProfileUpdateSchema.safeParse({}).success, false);
  assert.equal(
    writerProfileUpdateSchema.safeParse({
      name: "Adaora Nwosu",
      slug: "adaora-nwosu",
      roleTitle: "Senior Education Reporter",
      avatarUrl: "https://cdn.quill.org/adaora.jpg",
    }).success,
    true
  );
  assert.equal(
    writerProfileUpdateSchema.safeParse({
      slug: "Invalid Slug With Spaces!",
    }).success,
    false
  );
  assert.deepEqual(
    findForbiddenFields(
      { name: "Adaora", role: "admin", userId: "hijack" },
      FORBIDDEN_WRITER_PROFILE_FIELDS
    ),
    ["role", "userId"]
  );
});

test("Phase 6: parseWriterDraftListQuery normalizes defaults and enforces bounds", () => {
  const defaults = parseWriterDraftListQuery(new URLSearchParams());
  assert.equal(defaults.success, true);
  if (defaults.success) {
    assert.equal(defaults.data.type, "all");
    assert.equal(defaults.data.status, "all");
    assert.equal(defaults.data.page, 1);
    assert.equal(defaults.data.pageSize, DEFAULT_WRITER_PAGE_SIZE);
  }

  const custom = parseWriterDraftListQuery(
    new URLSearchParams({
      type: "guide",
      status: "draft",
      q: "fellowships",
      page: "2",
      pageSize: "15",
    })
  );
  assert.equal(custom.success, true);
  if (custom.success) {
    assert.equal(custom.data.type, "guide");
    assert.equal(custom.data.status, "draft");
    assert.equal(custom.data.q, "fellowships");
    assert.equal(custom.data.page, 2);
    assert.equal(custom.data.pageSize, 15);
  }

  const invalidSize = parseWriterDraftListQuery(
    new URLSearchParams({ pageSize: String(MAX_WRITER_PAGE_SIZE + 1) })
  );
  assert.equal(invalidSize.success, false);

  const conflict = parseWriterDraftListQuery(
    new URLSearchParams({ pageSize: "10", limit: "20" })
  );
  assert.equal(conflict.success, false);
});

test("Phase 6: writer route handlers wire permission guards, email verification, and rate limiting", () => {
  const writerRoutes = [
    path.resolve(process.cwd(), "src/app/api/v1/writer/profile/route.ts"),
    path.resolve(process.cwd(), "src/app/api/v1/writer/drafts/route.ts"),
    path.resolve(process.cwd(), "src/app/api/v1/writer/drafts/[id]/route.ts"),
  ];

  for (const routePath of writerRoutes) {
    assert.equal(fs.existsSync(routePath), true, `Missing ${routePath}`);
    const content = fs.readFileSync(routePath, "utf8");
    assert.match(content, /requirePermissionSession/);
    assert.match(content, /content:edit_own_draft/);
    assert.match(content, /requireVerifiedEmail:\s*true/);
    assert.match(content, /authoritative:\s*true/);
    assert.match(content, /checkRateLimit/);
  }
});
