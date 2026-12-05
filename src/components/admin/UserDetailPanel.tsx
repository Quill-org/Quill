"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import {
  ADMIN_USER_ROLES,
  adminClient,
  toSafeAdminErrorMessage,
  validateAccountStatusInput,
  validateRoleAssignmentInput,
} from "@/lib/admin";
import { isApiError } from "@/lib/api";
import type { AdminUserDetail } from "@/types/admin";
import type { AuthRole } from "@/types/auth";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { useAuth } from "../AuthProvider";
import {
  AccountStatusBadge,
  RoleBadge,
  formatAdminDateTime,
} from "./RoleBadge";

interface UserDetailPanelProps {
  userId: string;
}

export function UserDetailPanel({ userId }: UserDetailPanelProps) {
  const { user: currentUser, refreshSession } = useAuth();

  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [selectedRole, setSelectedRole] = useState<AuthRole>("reader");
  const [roleReason, setRoleReason] = useState("");
  const [confirmingRole, setConfirmingRole] = useState(false);
  const [roleBusy, setRoleBusy] = useState(false);

  const [suspensionReason, setSuspensionReason] = useState("");
  const [suspensionDays, setSuspensionDays] = useState("");
  const [confirmingStatus, setConfirmingStatus] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const handleRetry = useCallback(() => {
    setLoadError(null);
    setLoading(true);
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;
    adminClient
      .getUserDetail(userId)
      .then((record) => {
        if (!active) return;
        setDetail(record);
        setSelectedRole(record.role);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (isApiError(err) && (err.status === 401 || err.status === 403)) {
          void refreshSession({ authoritative: true });
        }
        setLoadError(toSafeAdminErrorMessage(err, "user_detail"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshSession, reloadNonce, userId]);

  if (loading && !detail) {
    return <LoadingState message="Loading account metadata..." />;
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#2563EB] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Users
        </Link>
        <ErrorState
          title="Unable to load user account"
          message={loadError}
          onRetry={handleRetry}
        />
      </div>
    );
  }

  if (!detail) return null;

  const isSelf = currentUser?.id === detail.id;
  const roleUnchanged = selectedRole === detail.role;

  async function handleConfirmRoleChange() {
    if (!detail) return;
    setActionError(null);
    setActionSuccess(null);

    const validation = validateRoleAssignmentInput({
      role: selectedRole,
      reason: roleReason,
    });
    if (!validation.valid) {
      setActionError(validation.message || "Invalid role assignment input.");
      return;
    }

    setRoleBusy(true);
    try {
      const updated = await adminClient.updateUserRole(detail.id, {
        role: selectedRole,
        reason: roleReason.trim() || undefined,
      });
      setDetail(updated);
      setSelectedRole(updated.role);
      setRoleReason("");
      setConfirmingRole(false);
      setActionSuccess(`Account role updated to "${updated.role}".`);
    } catch (err) {
      setActionError(toSafeAdminErrorMessage(err, "role_update"));
    } finally {
      setRoleBusy(false);
    }
  }

  async function handleConfirmStatusChange() {
    if (!detail) return;
    setActionError(null);
    setActionSuccess(null);

    const nextAction =
      detail.status === "suspended" ? "reactivate" : "suspend";
    const parsedDays = suspensionDays.trim()
      ? Number(suspensionDays.trim())
      : undefined;

    const validation = validateAccountStatusInput({
      action: nextAction,
      reason: suspensionReason,
      ...(parsedDays !== undefined ? { expiresInDays: parsedDays } : {}),
    });

    if (!validation.valid) {
      setActionError(
        validation.message || "Provide valid suspension details."
      );
      return;
    }

    setStatusBusy(true);
    try {
      const updated = await adminClient.updateUserStatus(detail.id, {
        action: nextAction,
        reason: suspensionReason.trim() || undefined,
        ...(parsedDays !== undefined ? { expiresInDays: parsedDays } : {}),
      });
      setDetail(updated);
      setSuspensionReason("");
      setSuspensionDays("");
      setConfirmingStatus(false);
      setActionSuccess(
        updated.status === "suspended"
          ? "Account suspended and active sessions terminated."
          : "Account reactivated cleanly."
      );
    } catch (err) {
      setActionError(toSafeAdminErrorMessage(err, "status_update"));
    } finally {
      setStatusBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#2563EB] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Users
        </Link>
      </div>

      {actionError && (
        <div
          role="alert"
          className="border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
        >
          {actionError}
        </div>
      )}

      {actionSuccess && (
        <div
          role="status"
          className="border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-[13px] text-[#065F46]"
        >
          {actionSuccess}
        </div>
      )}

      {/* Safe Account Metadata */}
      <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E7EB] pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-serif text-[26px] font-medium text-[#111827]">
                {detail.name}
              </h2>
              <RoleBadge role={detail.role} />
              <AccountStatusBadge status={detail.status} />
            </div>
            <p className="mt-1 text-[13px] text-[#6B7280]">{detail.email}</p>
          </div>
          {isSelf && (
            <span className="border border-[#BFDBFE] bg-[#EFF6FF] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#1E40AF] self-start">
              Your Current Session Account
            </span>
          )}
        </div>

        <dl className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-[13px]">
          <div>
            <dt className="text-[11px] uppercase tracking-[0.08em] text-[#6B7280]">
              User ID
            </dt>
            <dd className="mt-1 font-mono text-[12px] text-[#111827]">
              {detail.id}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.08em] text-[#6B7280]">
              Email Verification
            </dt>
            <dd className="mt-1 font-medium text-[#111827]">
              {detail.emailVerified ? "Verified" : "Unverified"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.08em] text-[#6B7280]">
              Active Sessions
            </dt>
            <dd className="mt-1 font-medium text-[#111827]">
              {detail.activeSessionCount}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.08em] text-[#6B7280]">
              Auth Providers
            </dt>
            <dd className="mt-1 text-[#111827]">
              {detail.providers.length > 0
                ? detail.providers.join(", ")
                : "credential"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.08em] text-[#6B7280]">
              Linked Author Profile
            </dt>
            <dd className="mt-1 text-[#111827]">
              {detail.linkedAuthor
                ? `${detail.linkedAuthor.name} (${detail.authoredContentCount} items)`
                : "None"}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] uppercase tracking-[0.08em] text-[#6B7280]">
              Account Created
            </dt>
            <dd className="mt-1 text-[#111827]">
              {formatAdminDateTime(detail.createdAt)}
            </dd>
          </div>
        </dl>

        {detail.status === "suspended" && (
          <div className="mt-5 border border-[#FECACA] bg-[#FEF2F2] p-4 text-[13px] text-[#991B1B]">
            <p className="font-semibold">Suspension Active</p>
            <p className="mt-1">
              Reason: {detail.banReason || "Administrative suspension"}
            </p>
            {detail.banExpires && (
              <p className="mt-1 text-[12px]">
                Expires: {formatAdminDateTime(detail.banExpires)}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Role & Status Governance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Role Assignment */}
        <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 space-y-4">
          <div>
            <h3 className="font-serif text-[20px] font-medium text-[#111827]">
              Role Assignment
            </h3>
            <p className="mt-1 text-[13px] text-[#6B7280]">
              Changes user capability immediately and writes an audit record. Self-demotion and removing the final active administrator are blocked.
            </p>
          </div>

          <div className="space-y-3">
            <label className="block text-[12px] font-medium text-[#374151]">
              Target Role
              <select
                value={selectedRole}
                disabled={isSelf}
                onChange={(e) => {
                  setSelectedRole(e.target.value as AuthRole);
                  setConfirmingRole(false);
                }}
                className="mt-1 block w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-[13px] text-[#111827] disabled:bg-[#F3F4F6]"
              >
                {ADMIN_USER_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-[12px] font-medium text-[#374151]">
              Audit Reason (optional)
              <input
                type="text"
                value={roleReason}
                disabled={isSelf}
                onChange={(e) => setRoleReason(e.target.value)}
                placeholder="e.g. Approved editorial desk onboarding"
                className="mt-1 block w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-[13px] text-[#111827] disabled:bg-[#F3F4F6]"
              />
            </label>
          </div>

          {isSelf ? (
            <p className="text-[12px] text-[#6B7280]">
              You cannot change or demote your own administrator role from this screen.
            </p>
          ) : !confirmingRole ? (
            <button
              type="button"
              disabled={roleUnchanged || roleBusy}
              onClick={() => {
                setActionError(null);
                setConfirmingRole(true);
              }}
              className="border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] disabled:opacity-40 hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
            >
              Review Role Change
            </button>
          ) : (
            <div className="border border-[#FDE68A] bg-[#FFFBEB] p-4 space-y-3">
              <p className="text-[13px] font-medium text-[#92400E]">
                Confirm updating {detail.name}&apos;s role from{" "}
                <strong>{detail.role}</strong> to <strong>{selectedRole}</strong>?
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={roleBusy}
                  onClick={() => void handleConfirmRoleChange()}
                  className="border border-[#111827] bg-[#111827] px-3.5 py-1.5 text-[12px] font-medium text-[#FFFFFF] disabled:opacity-50"
                >
                  {roleBusy ? "Saving..." : "Confirm Role Update"}
                </button>
                <button
                  type="button"
                  disabled={roleBusy}
                  onClick={() => setConfirmingRole(false)}
                  className="border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-1.5 text-[12px] font-medium text-[#374151]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Suspension / Reactivation */}
        <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 space-y-4">
          <div className="flex items-start gap-2.5">
            <ShieldAlert
              className="w-5 h-5 text-[#991B1B] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div>
              <h3 className="font-serif text-[20px] font-medium text-[#111827]">
                {detail.status === "suspended"
                  ? "Reactivate Account"
                  : "Suspend Account Access"}
              </h3>
              <p className="mt-1 text-[13px] text-[#6B7280]">
                {detail.status === "suspended"
                  ? "Restores sign-in access for this account."
                  : "Suspending blocks authentication immediately and terminates all active sessions."}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <label className="block text-[12px] font-medium text-[#374151]">
              {detail.status === "suspended"
                ? "Reactivation Note (optional)"
                : "Suspension Reason (required, 5+ chars)"}
              <input
                type="text"
                value={suspensionReason}
                disabled={isSelf}
                onChange={(e) => setSuspensionReason(e.target.value)}
                placeholder={
                  detail.status === "suspended"
                    ? "e.g. Account appeal verified"
                    : "e.g. Repeated policy violation"
                }
                className="mt-1 block w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-[13px] text-[#111827] disabled:bg-[#F3F4F6]"
              />
            </label>

            {detail.status !== "suspended" && (
              <label className="block text-[12px] font-medium text-[#374151]">
                Expires in Days (optional, leave empty for indefinite)
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={suspensionDays}
                  disabled={isSelf}
                  onChange={(e) => setSuspensionDays(e.target.value)}
                  placeholder="e.g. 30"
                  className="mt-1 block w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-[13px] text-[#111827] disabled:bg-[#F3F4F6]"
                />
              </label>
            )}
          </div>

          {isSelf ? (
            <p className="text-[12px] text-[#6B7280]">
              Administrators cannot suspend their own account.
            </p>
          ) : !confirmingStatus ? (
            <button
              type="button"
              disabled={statusBusy}
              onClick={() => {
                setActionError(null);
                setConfirmingStatus(true);
              }}
              className={`border px-4 py-2 text-[13px] font-medium transition-colors ${
                detail.status === "suspended"
                  ? "border-[#065F46] bg-[#065F46] text-[#FFFFFF]"
                  : "border-[#991B1B] bg-[#991B1B] text-[#FFFFFF]"
              }`}
            >
              {detail.status === "suspended"
                ? "Review Reactivation"
                : "Review Suspension"}
            </button>
          ) : (
            <div className="border border-[#FECACA] bg-[#FEF2F2] p-4 space-y-3">
              <p className="text-[13px] font-medium text-[#991B1B]">
                {detail.status === "suspended"
                  ? `Confirm reactivating ${detail.name}'s account?`
                  : `Confirm suspending ${detail.name} and invalidating ${detail.activeSessionCount} active session(s)?`}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={statusBusy}
                  onClick={() => void handleConfirmStatusChange()}
                  className="border border-[#991B1B] bg-[#991B1B] px-3.5 py-1.5 text-[12px] font-medium text-[#FFFFFF] disabled:opacity-50"
                >
                  {statusBusy
                    ? "Applying..."
                    : detail.status === "suspended"
                    ? "Confirm Reactivate"
                    : "Confirm Suspend"}
                </button>
                <button
                  type="button"
                  disabled={statusBusy}
                  onClick={() => setConfirmingStatus(false)}
                  className="border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-1.5 text-[12px] font-medium text-[#374151]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
