import { sql, type SQL } from "drizzle-orm";
import type { UserRole } from "../roles.ts";

export interface AdminMutationExecutor {
  execute<TRow extends Record<string, unknown>>(
    query: SQL
  ): Promise<{ rows: TRow[] }>;
}

export interface AtomicRoleMutationResult extends Record<string, unknown> {
  target_found: boolean;
  previous_role: string | null;
  new_role: string | null;
  blocked_final_admin: boolean;
}

export interface AtomicAccountStatusMutationResult
  extends Record<string, unknown> {
  target_found: boolean;
  updated_id: string | null;
  blocked_final_admin: boolean;
  revoked_sessions: number;
}

/**
 * Atomically updates a user's role under `FOR UPDATE` row locking across active
 * administrators so concurrent demotions can never remove the final active admin.
 */
export function buildUpdateUserRoleCteQuery(params: {
  targetUserId: string;
  nextRole: UserRole;
  now: Date;
}): SQL {
  const nowIso = params.now.toISOString();
  return sql`
    WITH locked_admins AS (
      SELECT id, role, banned, ban_expires
      FROM "user"
      WHERE role = 'admin'
      FOR UPDATE
    ),
    target_user AS (
      SELECT id, role, banned, ban_expires
      FROM "user"
      WHERE id = ${params.targetUserId}
      FOR UPDATE
    ),
    active_admin_count AS (
      SELECT COUNT(*)::int AS cnt
      FROM locked_admins
      WHERE banned IS NOT TRUE
        OR (ban_expires IS NOT NULL AND ban_expires <= ${nowIso}::timestamptz)
    ),
    guard AS (
      SELECT
        tu.id,
        tu.role AS previous_role,
        (
          tu.role = 'admin'
          AND (
            tu.banned IS NOT TRUE
            OR (tu.ban_expires IS NOT NULL AND tu.ban_expires <= ${nowIso}::timestamptz)
          )
          AND ${params.nextRole} <> 'admin'
          AND (SELECT cnt FROM active_admin_count) <= 1
        ) AS is_final_admin
      FROM target_user tu
    ),
    updated_user AS (
      UPDATE "user" u
      SET role = ${params.nextRole},
          updated_at = ${nowIso}::timestamptz
      FROM guard g
      WHERE u.id = g.id
        AND g.is_final_admin = FALSE
      RETURNING u.id, u.role
    )
    SELECT
      EXISTS(SELECT 1 FROM target_user) AS target_found,
      (SELECT previous_role FROM guard) AS previous_role,
      (SELECT role FROM updated_user) AS new_role,
      COALESCE((SELECT is_final_admin FROM guard), FALSE) AS blocked_final_admin
  `;
}

/**
 * Atomically suspends (ban + revoke active sessions) or reactivates a user account
 * while protecting the final active unbanned administrator under `FOR UPDATE`.
 */
export function buildUpdateUserAccountStatusCteQuery(params: {
  targetUserId: string;
  action: "suspend" | "reactivate";
  reason: string | null;
  banExpires: Date | null;
  now: Date;
}): SQL {
  const nowIso = params.now.toISOString();
  const isSuspend = params.action === "suspend";
  const banExpiresIso = params.banExpires ? params.banExpires.toISOString() : null;

  return sql`
    WITH locked_admins AS (
      SELECT id, role, banned, ban_expires
      FROM "user"
      WHERE role = 'admin'
      FOR UPDATE
    ),
    target_user AS (
      SELECT id, role, banned, ban_expires
      FROM "user"
      WHERE id = ${params.targetUserId}
      FOR UPDATE
    ),
    active_admin_count AS (
      SELECT COUNT(*)::int AS cnt
      FROM locked_admins
      WHERE banned IS NOT TRUE
        OR (ban_expires IS NOT NULL AND ban_expires <= ${nowIso}::timestamptz)
    ),
    guard AS (
      SELECT
        tu.id,
        (
          ${isSuspend} = TRUE
          AND tu.role = 'admin'
          AND (
            tu.banned IS NOT TRUE
            OR (tu.ban_expires IS NOT NULL AND tu.ban_expires <= ${nowIso}::timestamptz)
          )
          AND (SELECT cnt FROM active_admin_count) <= 1
        ) AS is_final_admin
      FROM target_user tu
    ),
    updated_user AS (
      UPDATE "user" u
      SET
        banned = ${isSuspend},
        ban_reason = CASE WHEN ${isSuspend} THEN ${params.reason} ELSE NULL END,
        ban_expires = CASE
          WHEN ${isSuspend} AND ${banExpiresIso}::text IS NOT NULL
            THEN ${banExpiresIso}::timestamptz
          ELSE NULL
        END,
        updated_at = ${nowIso}::timestamptz
      FROM guard g
      WHERE u.id = g.id
        AND g.is_final_admin = FALSE
      RETURNING u.id
    ),
    deleted_sessions AS (
      DELETE FROM "session" s
      WHERE ${isSuspend} = TRUE
        AND s.user_id IN (SELECT id FROM updated_user)
      RETURNING s.id
    )
    SELECT
      EXISTS(SELECT 1 FROM target_user) AS target_found,
      (SELECT id FROM updated_user) AS updated_id,
      COALESCE((SELECT is_final_admin FROM guard), FALSE) AS blocked_final_admin,
      (SELECT COUNT(*)::int FROM deleted_sessions) AS revoked_sessions
  `;
}
