import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

import {
  contentReportBodySchema,
  ENGAGEMENT_CONTENT_TYPES,
  engagementTargetSchema,
  findForbiddenEngagementFields,
  MAX_ENGAGEMENT_PAGE_SIZE,
  MAX_REPORT_EXPLANATION_LENGTH,
  parseEngagementDeleteQuery,
  parseEngagementListQuery,
  parseEngagementStatusQuery,
  REPORT_REASONS,
} from "../src/server/lib/validation/engagement.ts";

test("Phase 5: Drizzle migration for reader engagement is additive and includes FKs, checks, and unique constraints", () => {
  const drizzleDir = path.resolve(process.cwd(), "drizzle");
  const journalPath = path.join(drizzleDir, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
    entries: Array<{ idx: number; tag: string }>;
  };

  assert.ok(
    journal.entries.length >= 2,
    "Expected Phase 5 engagement migration entry in _journal.json"
  );
  const engagementEntry = journal.entries.find((entry) =>
    entry.tag.includes("engagement")
  );
  assert.ok(
    engagementEntry,
    "Expected Phase 5 engagement migration entry in _journal.json"
  );
  const sqlPath = path.join(drizzleDir, `${engagementEntry.tag}.sql`);
  assert.equal(fs.existsSync(sqlPath), true);

  const sqlText = fs.readFileSync(sqlPath, "utf8");
  assert.equal(/\bDROP\s+TABLE\b/i.test(sqlText), false);
  assert.equal(/\bDROP\s+COLUMN\b/i.test(sqlText), false);
  assert.equal(/\bTRUNCATE\b/i.test(sqlText), false);

  assert.match(sqlText, /CREATE TABLE "bookmarks"/);
  assert.match(sqlText, /CREATE TABLE "favorites"/);
  assert.match(sqlText, /CREATE TABLE "content_reports"/);
  assert.match(sqlText, /CONSTRAINT "bookmarks_target_xor_chk"/);
  assert.match(sqlText, /CONSTRAINT "favorites_target_xor_chk"/);
  assert.match(sqlText, /CONSTRAINT "content_reports_target_xor_chk"/);
  assert.match(sqlText, /CREATE UNIQUE INDEX "bookmarks_user_content_uniq"/);
  assert.match(sqlText, /CREATE UNIQUE INDEX "bookmarks_user_opportunity_uniq"/);
  assert.match(sqlText, /CREATE UNIQUE INDEX "favorites_user_content_uniq"/);
  assert.match(sqlText, /CREATE UNIQUE INDEX "favorites_user_opportunity_uniq"/);
  assert.match(
    sqlText,
    /CREATE UNIQUE INDEX "content_reports_user_content_pending_uniq"/
  );
  assert.match(
    sqlText,
    /CREATE UNIQUE INDEX "content_reports_user_opportunity_pending_uniq"/
  );
});

test("Phase 5: Bookmark and favorite target, filter, status, and delete schemas validate strictly", () => {
  for (const contentType of ENGAGEMENT_CONTENT_TYPES) {
    const okTarget = engagementTargetSchema.safeParse({
      contentType,
      contentId: "sample-slug-or-id",
    });
    assert.equal(okTarget.success, true);
  }

  assert.equal(
    engagementTargetSchema.safeParse({
      contentType: "admin_note",
      contentId: "x",
    }).success,
    false
  );

  // Strict object check rejects unpermitted fields
  assert.equal(
    engagementTargetSchema.safeParse({
      contentType: "article",
      contentId: "art_1",
      userId: "usr_hijack",
    }).success,
    false
  );
  assert.deepEqual(
    findForbiddenEngagementFields({
      contentType: "article",
      contentId: "art_1",
      status: "resolved",
      userId: "usr_2",
    }),
    ["status", "userId"]
  );

  // List query validation
  const listOk = parseEngagementListQuery(
    new URLSearchParams({ type: "opportunity", page: "2", pageSize: "12" })
  );
  assert.equal(listOk.success, true);
  if (listOk.success) {
    assert.deepEqual(listOk.data, {
      type: "opportunity",
      page: 2,
      pageSize: 12,
    });
  }

  assert.equal(
    parseEngagementListQuery(
      new URLSearchParams({ pageSize: String(MAX_ENGAGEMENT_PAGE_SIZE + 1) })
    ).success,
    false
  );
  assert.equal(
    parseEngagementListQuery(
      new URLSearchParams({ pageSize: "10", limit: "20" })
    ).success,
    false
  );

  // Status & delete query validation
  assert.equal(
    parseEngagementStatusQuery(
      new URLSearchParams({ contentType: "news", contentId: "news-1" })
    ).success,
    true
  );
  assert.equal(
    parseEngagementStatusQuery(new URLSearchParams({ contentType: "news" }))
      .success,
    false
  );

  const delById = parseEngagementDeleteQuery(new URLSearchParams({ id: "bmk_1" }));
  assert.equal(delById.success, true);
  const delByTarget = parseEngagementDeleteQuery(
    new URLSearchParams({ contentType: "guide", contentId: "guide-1" })
  );
  assert.equal(delByTarget.success, true);
  assert.equal(parseEngagementDeleteQuery(new URLSearchParams()).success, false);
});

test("Phase 5: Content report validation enforces controlled reasons, explanation bounds, and forbids status injection", () => {
  for (const reason of REPORT_REASONS) {
    const valid = contentReportBodySchema.safeParse({
      contentType: "article",
      contentId: "art_1",
      reason,
      explanation: "  Fact-check reference needs update. ",
    });
    assert.equal(valid.success, true);
    if (valid.success) {
      assert.equal(
        valid.data.explanation,
        "Fact-check reference needs update."
      );
    }
  }

  // Invalid reason rejected
  assert.equal(
    contentReportBodySchema.safeParse({
      contentType: "article",
      contentId: "art_1",
      reason: "fabricated_reason",
    }).success,
    false
  );

  // Too long explanation rejected
  assert.equal(
    contentReportBodySchema.safeParse({
      contentType: "news",
      contentId: "news_1",
      reason: "other",
      explanation: "x".repeat(MAX_REPORT_EXPLANATION_LENGTH + 1),
    }).success,
    false
  );

  // Client cannot supply report status
  assert.equal(
    contentReportBodySchema.safeParse({
      contentType: "guide",
      contentId: "guide_1",
      reason: "outdated_content",
      status: "resolved",
    }).success,
    false
  );
});
