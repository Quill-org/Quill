import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PgDialect } from "drizzle-orm/pg-core";

import { hasPermission } from "../src/server/lib/roles.ts";
import {
  adminAccountStatusSchema,
  adminRoleUpdateSchema,
  findForbiddenAdminFields,
  MAX_ADMIN_PAGE_SIZE,
  parseAdminAuditLogQuery,
  parseAdminContentQuery,
  parseAdminUsersQuery,
  sanitizeAuditDetails,
} from "../src/server/lib/validation/admin.ts";
import {
  buildUpdateUserAccountStatusCteQuery,
  buildUpdateUserRoleCteQuery,
} from "../src/server/lib/admin/atomic-user-mutations.ts";
import {
  executeAdminAccountStatusUpdate,
  executeAdminRoleUpdate,
  type AdminUserMutationPorts,
} from "../src/server/lib/admin/user-mutation-engine.ts";
import { ContentServiceError } from "../src/server/types/service.ts";

test("Phase 8 migration adds audit log composite indexes cleanly without dropping data", () => {
  const migrationSql = fs.readFileSync(
    path.resolve(
      process.cwd(),
      "drizzle/0004_phase8_admin_audit_indexes.sql"
    ),
    "utf8"
  );
  assert.match(migrationSql, /CREATE INDEX "audit_logs_action_created_idx"/);
  assert.match(migrationSql, /CREATE INDEX "audit_logs_entity_created_idx"/);
  assert.equal(/DROP\s+(TABLE|COLUMN|INDEX)/i.test(migrationSql), false);
});

test("Phase 8 role boundaries strictly isolate admin-only permissions from readers, writers, and editors", () => {
  for (const role of ["reader", "writer", "editor"] as const) {
    assert.equal(hasPermission(role, "users:manage"), false);
    assert.equal(hasPermission(role, "roles:assign"), false);
    assert.equal(hasPermission(role, "settings:manage"), false);
  }

  assert.equal(hasPermission("admin", "users:manage"), true);
  assert.equal(hasPermission("admin", "roles:assign"), true);
  assert.equal(hasPermission("admin", "settings:manage"), true);
  assert.equal(hasPermission("editor", "content:review"), true);
  assert.equal(hasPermission("editor", "content:publish"), true);
});

test("Phase 8 validation scrubs sensitive audit fields, rejects protected mutation keys, and enforces bounded queries", () => {
  const scrubbed = sanitizeAuditDetails({
    previousRole: "writer",
    nextRole: "editor",
    passwordHash: "secret_hash",
    accessToken: "tok_123",
    nested: {
      cookie: "abc",
      apiKey: "key_1",
      reason: "Editorial lead",
    },
  });

  assert.deepEqual(scrubbed, {
    previousRole: "writer",
    nextRole: "editor",
    nested: {
      reason: "Editorial lead",
    },
  });

  const forbidden = findForbiddenAdminFields({
    role: "editor",
    passwordHash: "hacked",
    emailVerified: true,
  });
  assert.deepEqual(forbidden.sort(), ["emailVerified", "passwordHash"]);

  assert.equal(
    adminRoleUpdateSchema.safeParse({ role: "superadmin" }).success,
    false
  );
  assert.equal(
    adminRoleUpdateSchema.safeParse({ role: "editor", reason: "Desk lead" })
      .success,
    true
  );

  assert.equal(
    adminAccountStatusSchema.safeParse({ action: "suspend", reason: "ok" })
      .success,
    false
  );
  assert.equal(
    adminAccountStatusSchema.safeParse({
      action: "suspend",
      reason: "Repeated policy violation",
      expiresInDays: 14,
    }).success,
    true
  );
  assert.equal(
    adminAccountStatusSchema.safeParse({ action: "reactivate" }).success,
    true
  );

  assert.equal(
    parseAdminUsersQuery(
      new URLSearchParams({
        role: "writer",
        status: "suspended",
        page: "2",
        pageSize: "20",
      })
    ).success,
    true
  );
  assert.equal(
    parseAdminUsersQuery(
      new URLSearchParams({ pageSize: String(MAX_ADMIN_PAGE_SIZE + 1) })
    ).success,
    false
  );

  assert.equal(
    parseAdminAuditLogQuery(
      new URLSearchParams({
        action: "admin.user",
        from: "2026-12-01",
        to: "2026-11-01",
      })
    ).success,
    false
  );
  assert.equal(
    parseAdminAuditLogQuery(
      new URLSearchParams({
        action: "admin.user",
        from: "2026-11-01",
        to: "2026-12-01",
      })
    ).success,
    true
  );

  assert.equal(
    parseAdminContentQuery(
      new URLSearchParams({ status: "in_review", type: "article" })
    ).success,
    true
  );
});

test("Phase 8 atomic SQL CTEs lock active admins FOR UPDATE and delete sessions upon suspension", () => {
  const dialect = new PgDialect();
  const now = new Date("2026-12-03T12:00:00.000Z");

  const roleCompiled = dialect.sqlToQuery(
    buildUpdateUserRoleCteQuery({
      targetUserId: "usr_target",
      nextRole: "editor",
      now,
    })
  );
  assert.match(roleCompiled.sql, /WITH locked_admins AS/i);
  assert.match(roleCompiled.sql, /FOR UPDATE/i);
  assert.match(roleCompiled.sql, /is_final_admin = FALSE/i);

  const suspendCompiled = dialect.sqlToQuery(
    buildUpdateUserAccountStatusCteQuery({
      targetUserId: "usr_target",
      action: "suspend",
      reason: "Policy violation",
      banExpires: null,
      now,
    })
  );
  assert.match(suspendCompiled.sql, /WITH locked_admins AS/i);
  assert.match(suspendCompiled.sql, /FOR UPDATE/i);
  assert.match(suspendCompiled.sql, /DELETE FROM "session"/i);
  assert.match(suspendCompiled.sql, /is_final_admin = FALSE/i);
});

function createInMemoryAdminMutationPorts(seedUsers: Array<{
  id: string;
  role: "reader" | "writer" | "editor" | "admin";
  banned: boolean;
}>): {
  ports: AdminUserMutationPorts;
  auditEvents: Array<{ action: string; entityId: string }>;
  getUsers: () => typeof seedUsers;
} {
  const users = seedUsers.map((u) => ({ ...u }));
  const auditEvents: Array<{ action: string; entityId: string }> = [];
  let lockPromise = Promise.resolve();

  const ports: AdminUserMutationPorts = {
    async execute<TRow extends Record<string, unknown>>(query: unknown) {
      // Simulate PostgreSQL row-level serialization under FOR UPDATE
      const prevLock = lockPromise;
      let release!: () => void;
      lockPromise = new Promise<void>((res) => {
        release = res;
      });
      await prevLock;
      await Promise.resolve();

      try {
        const dialect = new PgDialect();
        const compiled = dialect.sqlToQuery(
          query as Parameters<PgDialect["sqlToQuery"]>[0]
        );

        if (compiled.sql.includes("DELETE FROM \"session\"")) {
          // Account status update CTE: params[0] = targetUserId, params[2] = isSuspend
          const targetId = String(compiled.params[0]);
          const isReactivate = compiled.params[2] === false;
          const target = users.find((u) => u.id === targetId);
          if (!target) {
            return {
              rows: [
                {
                  target_found: false,
                  updated_id: null,
                  blocked_final_admin: false,
                  revoked_sessions: 0,
                } as unknown as TRow,
              ],
            };
          }

          const activeAdmins = users.filter(
            (u) => u.role === "admin" && !u.banned
          ).length;

          if (!isReactivate && target.role === "admin" && !target.banned && activeAdmins <= 1) {
            return {
              rows: [
                {
                  target_found: true,
                  updated_id: null,
                  blocked_final_admin: true,
                  revoked_sessions: 0,
                } as unknown as TRow,
              ],
            };
          }

          target.banned = !isReactivate;
          return {
            rows: [
              {
                target_found: true,
                updated_id: target.id,
                blocked_final_admin: false,
                revoked_sessions: isReactivate ? 0 : 2,
              } as unknown as TRow,
            ],
          };
        }

        // Role update CTE: params[0] = targetUserId, params[3] = nextRole
        const targetId = String(compiled.params[0]);
        const nextRole = String(compiled.params[3]) as
          | "reader"
          | "writer"
          | "editor"
          | "admin";
        const target = users.find((u) => u.id === targetId);
        if (!target) {
          return {
            rows: [
              {
                target_found: false,
                previous_role: null,
                new_role: null,
                blocked_final_admin: false,
              } as unknown as TRow,
            ],
          };
        }

        const activeAdmins = users.filter(
          (u) => u.role === "admin" && !u.banned
        ).length;
        if (
          target.role === "admin" &&
          !target.banned &&
          nextRole !== "admin" &&
          activeAdmins <= 1
        ) {
          return {
            rows: [
              {
                target_found: true,
                previous_role: target.role,
                new_role: null,
                blocked_final_admin: true,
              } as unknown as TRow,
            ],
          };
        }

        const previousRole = target.role;
        target.role = nextRole;
        return {
          rows: [
            {
              target_found: true,
              previous_role: previousRole,
              new_role: nextRole,
              blocked_final_admin: false,
            } as unknown as TRow,
          ],
        };
      } finally {
        release();
      }
    },
    async logAuditEvent(params) {
      auditEvents.push({ action: params.action, entityId: params.entityId });
    },
  };

  return { ports, auditEvents, getUsers: () => users };
}

test("Phase 8 guards block self-demotion, self-suspension, and concurrent final-admin removal", async () => {
  const { ports, auditEvents, getUsers } = createInMemoryAdminMutationPorts([
    { id: "usr_admin_1", role: "admin", banned: false },
    { id: "usr_admin_2", role: "admin", banned: false },
    { id: "usr_reader_1", role: "reader", banned: false },
  ]);

  // Self-demotion blocked
  await assert.rejects(
    () =>
      executeAdminRoleUpdate(ports, {
        actorAdminId: "usr_admin_1",
        targetUserId: "usr_admin_1",
        nextRole: "reader",
      }),
    (err: unknown) =>
      err instanceof ContentServiceError && err.code === "FORBIDDEN"
  );

  // Self-suspension blocked
  await assert.rejects(
    () =>
      executeAdminAccountStatusUpdate(ports, {
        actorAdminId: "usr_admin_1",
        targetUserId: "usr_admin_1",
        action: "suspend",
        reason: "Self lock attempt",
      }),
    (err: unknown) =>
      err instanceof ContentServiceError && err.code === "FORBIDDEN"
  );

  // Two concurrent attempts: admin_1 demotes admin_2 AND admin_2 demotes admin_1
  // With 2 active admins, serialized row locks let only the first succeed; the second is blocked as final admin!
  const race = await Promise.allSettled([
    executeAdminRoleUpdate(ports, {
      actorAdminId: "usr_admin_1",
      targetUserId: "usr_admin_2",
      nextRole: "editor",
      reason: "Transition to editorial desk",
    }),
    executeAdminRoleUpdate(ports, {
      actorAdminId: "usr_admin_2",
      targetUserId: "usr_admin_1",
      nextRole: "editor",
      reason: "Concurrent demotion",
    }),
  ]);

  const fulfilled = race.filter((r) => r.status === "fulfilled");
  const rejected = race.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.ok(
    rejected[0].status === "rejected" &&
      rejected[0].reason instanceof ContentServiceError &&
      rejected[0].reason.code === "CONFLICT"
  );

  const remainingActiveAdmins = getUsers().filter(
    (u) => u.role === "admin" && !u.banned
  );
  assert.equal(remainingActiveAdmins.length, 1);
  assert.equal(auditEvents.length, 1);

  // Suspending that last remaining active admin (by another actor ID check) must also fail CONFLICT
  await assert.rejects(
    () =>
      executeAdminAccountStatusUpdate(ports, {
        actorAdminId: "usr_other",
        targetUserId: remainingActiveAdmins[0].id,
        action: "suspend",
        reason: "Attempt final admin suspend",
      }),
    (err: unknown) =>
      err instanceof ContentServiceError && err.code === "CONFLICT"
  );
});

test("Phase 8 admin routes enforce authoritative verified admin access, read-only audit log, and workflow protection", () => {
  const adminHelpers = fs.readFileSync(
    path.resolve(process.cwd(), "src/server/lib/admin-route-helpers.ts"),
    "utf8"
  );
  assert.match(adminHelpers, /requirePermissionSession/);
  assert.match(adminHelpers, /requireVerifiedEmail:\s*true/);
  assert.match(adminHelpers, /authoritative:\s*true/);
  assert.match(adminHelpers, /authSession\.user\.role !== "admin"/);

  const adminRoutes = [
    "src/app/api/v1/admin/dashboard/route.ts",
    "src/app/api/v1/admin/users/route.ts",
    "src/app/api/v1/admin/users/[id]/route.ts",
    "src/app/api/v1/admin/users/[id]/role/route.ts",
    "src/app/api/v1/admin/users/[id]/status/route.ts",
    "src/app/api/v1/admin/audit-log/route.ts",
    "src/app/api/v1/admin/settings/route.ts",
    "src/app/api/v1/admin/content/route.ts",
    "src/app/api/v1/admin/content/[id]/route.ts",
  ];

  for (const rel of adminRoutes) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    assert.match(
      content,
      /requireAdminApiSession/,
      `${rel} must enforce requireAdminApiSession`
    );
  }

  // Audit log endpoint must strictly expose GET only (read-only)
  const auditRoute = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/api/v1/admin/audit-log/route.ts"),
    "utf8"
  );
  assert.match(auditRoute, /export async function GET/);
  assert.equal(/export async function (POST|PUT|PATCH|DELETE)/.test(auditRoute), false);

  // Admin content routes must preserve Phase 7 workflow transitions
  const adminContentList = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/api/v1/admin/content/route.ts"),
    "utf8"
  );
  assert.match(adminContentList, /input\.status !== "draft"/);

  const adminContentDetail = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/api/v1/admin/content/[id]/route.ts"),
    "utf8"
  );
  assert.match(adminContentDetail, /input\.status !== current\.status/);

  // admin.service.ts must never expose account password/secret/token fields
  const adminService = fs.readFileSync(
    path.resolve(process.cwd(), "src/server/services/admin.service.ts"),
    "utf8"
  );
  assert.equal(
    /account\.(password|accessToken|refreshToken|idToken)/.test(adminService),
    false
  );
});
