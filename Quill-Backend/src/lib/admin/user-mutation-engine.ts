import type { SQL } from "drizzle-orm";
import { USER_ROLES, type UserRole } from "../roles.ts";
import { ContentServiceError } from "../../types/service.ts";
import {
  buildUpdateUserAccountStatusCteQuery,
  buildUpdateUserRoleCteQuery,
  type AdminMutationExecutor,
  type AtomicAccountStatusMutationResult,
  type AtomicRoleMutationResult,
} from "./atomic-user-mutations.ts";

export interface AdminUserMutationPorts extends AdminMutationExecutor {
  logAuditEvent(params: {
    actorUserId: string;
    action: string;
    entityType: string;
    entityId: string;
    details?: Record<string, unknown>;
  }): Promise<void>;
  now?: () => Date;
}

export async function executeAdminRoleUpdate(
  ports: AdminUserMutationPorts,
  params: {
    actorAdminId: string;
    targetUserId: string;
    nextRole: UserRole;
    reason?: string | null;
  }
): Promise<{ previousRole: UserRole; nextRole: UserRole }> {
  if (!USER_ROLES.includes(params.nextRole)) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Invalid role specified."
    );
  }

  if (
    params.targetUserId === params.actorAdminId &&
    params.nextRole !== "admin"
  ) {
    throw new ContentServiceError(
      "FORBIDDEN",
      "Administrators cannot remove or demote their own administrator role."
    );
  }

  const now = ports.now ? ports.now() : new Date();
  const result = await ports.execute<AtomicRoleMutationResult>(
    buildUpdateUserRoleCteQuery({
      targetUserId: params.targetUserId,
      nextRole: params.nextRole,
      now,
    }) as SQL
  );

  const row = result.rows[0];
  if (!row?.target_found) {
    throw new ContentServiceError("NOT_FOUND", "User account not found.");
  }

  if (row.blocked_final_admin) {
    throw new ContentServiceError(
      "CONFLICT",
      "Cannot demote the final active administrator account."
    );
  }

  if (!row.new_role) {
    throw new ContentServiceError(
      "CONFLICT",
      "Unable to update user role right now."
    );
  }

  const previousRole = (
    USER_ROLES.includes(row.previous_role as UserRole)
      ? row.previous_role
      : "reader"
  ) as UserRole;

  await ports.logAuditEvent({
    actorUserId: params.actorAdminId,
    action: "admin.user_role_updated",
    entityType: "user",
    entityId: params.targetUserId,
    details: {
      previousRole,
      nextRole: params.nextRole,
      ...(params.reason?.trim() ? { reason: params.reason.trim() } : {}),
    },
  });

  return { previousRole, nextRole: params.nextRole };
}

export async function executeAdminAccountStatusUpdate(
  ports: AdminUserMutationPorts,
  params: {
    actorAdminId: string;
    targetUserId: string;
    action: "suspend" | "reactivate";
    reason?: string | null;
    expiresInDays?: number | null;
  }
): Promise<{ status: "active" | "suspended"; revokedSessions: number }> {
  if (
    params.targetUserId === params.actorAdminId &&
    params.action === "suspend"
  ) {
    throw new ContentServiceError(
      "FORBIDDEN",
      "Administrators cannot suspend their own account."
    );
  }

  const now = ports.now ? ports.now() : new Date();
  const cleanReason =
    params.action === "suspend" ? params.reason?.trim() || null : null;
  const banExpires =
    params.action === "suspend" &&
    typeof params.expiresInDays === "number" &&
    params.expiresInDays >= 1
      ? new Date(now.getTime() + params.expiresInDays * 24 * 60 * 60 * 1000)
      : null;

  const result = await ports.execute<AtomicAccountStatusMutationResult>(
    buildUpdateUserAccountStatusCteQuery({
      targetUserId: params.targetUserId,
      action: params.action,
      reason: cleanReason,
      banExpires,
      now,
    }) as SQL
  );

  const row = result.rows[0];
  if (!row?.target_found) {
    throw new ContentServiceError("NOT_FOUND", "User account not found.");
  }

  if (row.blocked_final_admin) {
    throw new ContentServiceError(
      "CONFLICT",
      "Cannot suspend the final active administrator account."
    );
  }

  if (!row.updated_id) {
    throw new ContentServiceError(
      "CONFLICT",
      "Unable to update user account status right now."
    );
  }

  const revokedSessions = Number(row.revoked_sessions ?? 0);
  await ports.logAuditEvent({
    actorUserId: params.actorAdminId,
    action:
      params.action === "suspend"
        ? "admin.user_suspended"
        : "admin.user_reactivated",
    entityType: "user",
    entityId: params.targetUserId,
    details: {
      revokedSessions,
      ...(cleanReason ? { reason: cleanReason } : {}),
      ...(banExpires ? { banExpires: banExpires.toISOString() } : {}),
    },
  });

  return {
    status: params.action === "suspend" ? "suspended" : "active",
    revokedSessions,
  };
}
