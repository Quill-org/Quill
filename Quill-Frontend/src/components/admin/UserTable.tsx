"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import {
  ADMIN_USER_ROLE_FILTERS,
  ADMIN_USER_STATUS_FILTERS,
  adminClient,
  toSafeAdminErrorMessage,
} from "@/lib/admin";
import { isApiError } from "@/lib/api";
import type {
  AdminUserRoleFilter,
  AdminUserStatusFilter,
  PaginatedAdminUsers,
} from "@/types/admin";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { EmptyState } from "../EmptyState";
import { useAuth } from "../AuthProvider";
import {
  AccountStatusBadge,
  RoleBadge,
  formatAdminDateTime,
} from "./RoleBadge";

export function UserTable() {
  const { refreshSession } = useAuth();

  const [data, setData] = useState<PaginatedAdminUsers | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [roleFilter, setRoleFilter] = useState<AdminUserRoleFilter>("all");
  const [statusFilter, setStatusFilter] =
    useState<AdminUserStatusFilter>("all");
  const [searchInput, setSearchInput] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);

  const handleRetry = useCallback(() => {
    setError(null);
    setLoading(true);
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;
    adminClient
      .listUsers({
        role: roleFilter,
        status: statusFilter,
        q: submittedSearch || undefined,
        page,
        pageSize: 20,
      })
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (isApiError(err) && (err.status === 401 || err.status === 403)) {
          void refreshSession({ authoritative: true });
        }
        setError(toSafeAdminErrorMessage(err, "users"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, refreshSession, reloadNonce, roleFilter, statusFilter, submittedSearch]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setPage(1);
    setSubmittedSearch(searchInput.trim());
  }

  function clearFilters() {
    setLoading(true);
    setRoleFilter("all");
    setStatusFilter("all");
    setSearchInput("");
    setSubmittedSearch("");
    setPage(1);
  }

  return (
    <div className="space-y-6">
      {/* Filters & Search */}
      <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
              Role Filter
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ADMIN_USER_ROLE_FILTERS.map((role) => (
                <button
                  key={role}
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    setRoleFilter(role);
                    setPage(1);
                  }}
                  className={`border px-3 py-1 text-[12px] font-medium capitalize transition-colors ${
                    roleFilter === role
                      ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                      : "border-[#E5E7EB] bg-[#FFFFFF] text-[#374151] hover:border-[#111827]"
                  }`}
                >
                  {role}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
              Account Status
            </p>
            <div className="flex flex-wrap gap-1.5">
              {ADMIN_USER_STATUS_FILTERS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    setStatusFilter(st);
                    setPage(1);
                  }}
                  className={`border px-3 py-1 text-[12px] font-medium capitalize transition-colors ${
                    statusFilter === st
                      ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                      : "border-[#E5E7EB] bg-[#FFFFFF] text-[#374151] hover:border-[#111827]"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search users by name or email..."
              className="w-full border border-[#E5E7EB] bg-[#FFFFFF] pl-9 pr-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
          >
            Search
          </button>
        </form>
      </section>

      {loading && !data ? (
        <LoadingState message="Loading Quill accounts..." />
      ) : error ? (
        <ErrorState
          title="Unable to load users"
          message={error}
          onRetry={handleRetry}
        />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="No matching user accounts"
          description="Try broadening your role filter, account status filter, or search query."
          actionLabel="Clear Filters"
          onAction={clearFilters}
        />
      ) : (
        <section className="border border-[#E5E7EB] bg-[#FFFFFF] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B7280]">
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Verified</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] text-[13px]">
                {data.items.map((u) => (
                  <tr key={u.id} className="hover:bg-[#FAFAFA]">
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-[#111827]">{u.name}</p>
                      <p className="text-[12px] text-[#6B7280]">{u.email}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <RoleBadge role={u.role} />
                    </td>
                    <td className="px-4 py-3.5">
                      <AccountStatusBadge status={u.status} />
                    </td>
                    <td className="px-4 py-3.5 text-[12px] text-[#4B5563]">
                      {u.emailVerified ? "Verified" : "Unverified"}
                    </td>
                    <td className="px-4 py-3.5 text-[12px] text-[#6B7280]">
                      {formatAdminDateTime(u.createdAt)}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        href={`/admin/users/${encodeURIComponent(u.id)}`}
                        className="inline-flex items-center gap-1 font-medium text-[#2563EB] hover:underline"
                      >
                        Inspect
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.pagination.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[#E5E7EB] px-4 py-3 text-[12px] text-[#6B7280]">
              <span>
                Page {data.pagination.page} of {data.pagination.totalPages} (
                {data.pagination.total} users)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!data.pagination.hasPreviousPage || loading}
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => Math.max(1, p - 1));
                  }}
                  className="border border-[#E5E7EB] px-3 py-1 text-[#111827] disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!data.pagination.hasNextPage || loading}
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => p + 1);
                  }}
                  className="border border-[#E5E7EB] px-3 py-1 text-[#111827] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
