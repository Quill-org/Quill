import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

import {
  extractDatabaseErrorCode,
  mapDatabaseError,
  sanitizeDatabaseErrorForLog,
} from "../src/server/lib/db-errors.ts";
import {
  computePaginationMeta,
  getClosingSoonCutoff,
  MAX_PAGE_SIZE,
  normalizePagination,
} from "../src/server/lib/query-helpers.ts";

test("Phase 3: package.json pins explicit versions with zero 'latest' ranges", () => {
  const pkgPath = path.resolve(process.cwd(), "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };

  for (const [name, version] of Object.entries({
    ...pkg.dependencies,
    ...pkg.devDependencies,
  })) {
    assert.notEqual(
      version,
      "latest",
      `Package ${name} must not use unstable 'latest' version`
    );
    assert.match(
      version,
      /^\^?\d+\.\d+\.\d+/,
      `Package ${name} has invalid semver range: ${version}`
    );
  }
});

test("Phase 3: Drizzle migration artifacts exist, match journal, and are non-destructive", () => {
  const drizzleDir = path.resolve(process.cwd(), "drizzle");
  const journalPath = path.join(drizzleDir, "meta", "_journal.json");
  assert.equal(fs.existsSync(journalPath), true, "Missing drizzle journal");

  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
    dialect: string;
    entries: Array<{ idx: number; tag: string }>;
  };

  assert.equal(journal.dialect, "postgresql");
  assert.ok(journal.entries.length >= 1, "Expected at least one migration entry");

  const first = journal.entries[0];
  const sqlPath = path.join(drizzleDir, `${first.tag}.sql`);
  const snapshotPath = path.join(
    drizzleDir,
    "meta",
    `${String(first.idx).padStart(4, "0")}_snapshot.json`
  );

  assert.equal(fs.existsSync(sqlPath), true, `Missing SQL file ${sqlPath}`);
  assert.equal(
    fs.existsSync(snapshotPath),
    true,
    `Missing snapshot file ${snapshotPath}`
  );

  const migrationSql = fs.readFileSync(sqlPath, "utf8");

  // Ensure no destructive DDL statements exist in initial migration
  assert.equal(/\bDROP\s+TABLE\b/i.test(migrationSql), false);
  assert.equal(/\bDROP\s+COLUMN\b/i.test(migrationSql), false);
  assert.equal(/\bTRUNCATE\b/i.test(migrationSql), false);

  // Verify Phase 1 & 2 schema elements and key performance indexes are present
  assert.match(migrationSql, /"role" text DEFAULT 'reader' NOT NULL/);
  assert.match(migrationSql, /"confirmation_expires_at" timestamp with time zone/);
  assert.match(migrationSql, /CREATE INDEX "contents_status_published_at_idx"/);
  assert.match(migrationSql, /CREATE INDEX "opportunities_status_deadline_idx"/);
  assert.match(migrationSql, /CREATE INDEX "session_user_id_idx"/);
  assert.match(migrationSql, /CREATE INDEX "verification_identifier_idx"/);
  assert.match(migrationSql, /CREATE INDEX "rate_limits_reset_at_idx"/);
});

test("Phase 3: Database error mapping returns safe ContentServiceError codes and redacts URLs", () => {
  const uniqueErr = Object.assign(new Error("duplicate key value"), {
    code: "23505",
  });
  const mappedUnique = mapDatabaseError(uniqueErr);
  assert.equal(mappedUnique?.code, "CONFLICT");

  const nestedFkErr = new Error("query failed", {
    cause: Object.assign(new Error("fk violation"), { code: "23503" }),
  });
  assert.equal(extractDatabaseErrorCode(nestedFkErr), "23503");
  assert.equal(mapDatabaseError(nestedFkErr)?.code, "VALIDATION_ERROR");

  const invalidTypeErr = Object.assign(new Error("invalid input"), {
    code: "22P02",
  });
  assert.equal(mapDatabaseError(invalidTypeErr)?.code, "VALIDATION_ERROR");

  const transientErr = Object.assign(new Error("conn refused"), {
    code: "ECONNREFUSED",
  });
  assert.equal(mapDatabaseError(transientErr)?.code, "INTERNAL_ERROR");

  const unknownErr = new Error(
    "Failed connecting to postgresql://admin:supersecret@db.neon.tech/quill"
  );
  assert.equal(mapDatabaseError(unknownErr), null);
  const sanitized = sanitizeDatabaseErrorForLog(unknownErr);
  assert.equal(sanitized.message.includes("supersecret"), false);
  assert.equal(sanitized.message.includes("postgresql://[REDACTED]"), true);
});

test("Phase 3: Query pagination and closing-soon cutoff helpers behave deterministically", () => {
  assert.deepEqual(normalizePagination(undefined, undefined), {
    page: 1,
    pageSize: 24,
    offset: 0,
  });
  assert.deepEqual(normalizePagination(-3, 999), {
    page: 1,
    pageSize: MAX_PAGE_SIZE,
    offset: 0,
  });
  assert.deepEqual(normalizePagination(3, 10), {
    page: 3,
    pageSize: 10,
    offset: 20,
  });
  assert.deepEqual(computePaginationMeta(2, 10, 25), {
    page: 2,
    pageSize: 10,
    total: 25,
    totalPages: 3,
  });

  const now = new Date("2026-12-01T00:00:00.000Z");
  const cutoff = getClosingSoonCutoff(now);
  assert.equal(cutoff.toISOString(), "2026-12-11T00:00:00.000Z");
});
