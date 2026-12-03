"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { adminClient, toSafeAdminErrorMessage } from "@/lib/admin";
import { isApiError } from "@/lib/api";
import type { PaginatedAdminAuditLogs } from "@/types/admin";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { EmptyState } from "../EmptyState";
import { useAuth } from "../AuthProvider";
import { formatAdminDateTime } from "./RoleBadge";

export function AuditLogTable() {
  const { refreshSession } = useAuth();

  const [data, setData] = useState<PaginatedAdminAuditLogs | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [actionInput, setActionInput] = useState("");
  const [entityTypeInput, setEntityTypeInput] = useState("");
  const [actorInput, setActorInput] = useState("");
  const [fromInput, setFromInput] = useState("");
  const [toInput, setToInput] = useState("");
  const [queryInput, setQueryInput] = useState("");

  const [appliedFilters, setAppliedFilters] = useState({
    action: "",
    entityType: "",
    actorUserId: "",
    from: "",
    to: "",
    q: "",
  });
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
      .listAuditLogs({
        action: appliedFilters.action || undefined,
        entityType: appliedFilters.entityType || undefined,
        actorUserId: appliedFilters.actorUserId || undefined,
        from: appliedFilters.from || undefined,
        to: appliedFilters.to || undefined,
        q: appliedFilters.q || undefined,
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
        setError(toSafeAdminErrorMessage(err, "audit_log"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [appliedFilters, page, refreshSession, reloadNonce]);

  function handleApplyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setPage(1);
    setAppliedFilters({
      action: actionInput.trim(),
      entityType: entityTypeInput.trim(),
      actorUserId: actorInput.trim(),
      from: fromInput,
      to: toInput,
      q: queryInput.trim(),
    });
  }

  function handleReset() {
    setLoading(true);
    setActionInput("");
    setEntityTypeInput("");
    setActorInput("");
    setFromInput("");
    setToInput("");
    setQueryInput("");
    setPage(1);
    setAppliedFilters({
      action: "",
      entityType: "",
      actorUserId: "",
      from: "",
      to: "",
      q: "",
    });
  }

  return (
    <div className="space-y-6">
      <div className="border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3 text-[12px] text-[#4B5563]">
        Audit logs are read-only and immutable. Sensitive credential, token, and password fields are automatically scrubbed.
      </div>

      {/* Filters */}
      <form
        onSubmit={handleApplyFilters}
        className="border border-[#E5E7EB] bg-[#FFFFFF] p-4 sm:p-5 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="block text-[12px] font-medium text-[#374151]">
            Action Prefix / Name
            <input
              type="text"
              value={actionInput}
              onChange={(e) => setActionInput(e.target.value)}
              placeholder="e.g. admin.user"
              className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
            />
          </label>
          <label className="block text-[12px] font-medium text-[#374151]">
            Entity Type
            <input
              type="text"
              value={entityTypeInput}
              onChange={(e) => setEntityTypeInput(e.target.value)}
              placeholder="e.g. user, content, site_settings"
              className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
            />
          </label>
          <label className="block text-[12px] font-medium text-[#374151]">
            Actor User ID
            <input
              type="text"
              value={actorInput}
              onChange={(e) => setActorInput(e.target.value)}
              placeholder="e.g. usr_..."
              className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
            />
          </label>
          <label className="block text-[12px] font-medium text-[#374151]">
            From Date
            <input
              type="date"
              value={fromInput}
              onChange={(e) => setFromInput(e.target.value)}
              className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
            />
          </label>
          <label className="block text-[12px] font-medium text-[#374151]">
            To Date
            <input
              type="date"
              value={toInput}
              onChange={(e) => setToInput(e.target.value)}
              className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
            />
          </label>
          <label className="block text-[12px] font-medium text-[#374151]">
            Search Query
            <input
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Search action or entity ID..."
              className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            className="border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF]"
          >
            Apply Filters
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#374151]"
          >
            Reset
          </button>
        </div>
      </form>

      {loading && !data ? (
        <LoadingState message="Loading audit log entries..." />
      ) : error ? (
        <ErrorState
          title="Unable to load audit log"
          message={error}
          onRetry={handleRetry}
        />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="No matching audit events"
          description="No audit entries matched the selected action, actor, or date criteria."
          actionLabel="Clear Filters"
          onAction={handleReset}
        />
      ) : (
        <section className="border border-[#E5E7EB] bg-[#FFFFFF] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B7280]">
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Target Entity</th>
                  <th className="px-4 py-3">Safe Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] text-[13px]">
                {data.items.map((entry) => (
                  <tr key={entry.id} className="align-top">
                    <td className="px-4 py-3.5 text-[12px] text-[#6B7280] whitespace-nowrap">
                      {formatAdminDateTime(entry.createdAt)}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[12px] font-semibold text-[#111827]">
                      {entry.action}
                    </td>
                    <td className="px-4 py-3.5 text-[12px] text-[#374151]">
                      {entry.actor ? (
                        <>
                          <span className="font-medium text-[#111827]">
                            {entry.actor.name}
                          </span>{" "}
                          <span className="text-[#6B7280]">
                            ({entry.actor.role})
                          </span>
                        </>
                      ) : (
                        <span className="text-[#6B7280]">
                          {entry.actorUserId ?? "System"}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-[12px] text-[#374151]">
                      <span className="font-medium">{entry.entityType}</span>{" "}
                      <span className="font-mono text-[11px] text-[#6B7280]">
                        {entry.entityId}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[11px] text-[#4B5563] max-w-md break-all">
                      {Object.keys(entry.details).length > 0
                        ? JSON.stringify(entry.details)
                        : "—"}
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
                {data.pagination.total} events)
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
