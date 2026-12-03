"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import {
  ADMIN_CONTENT_STATUS_FILTERS,
  ADMIN_CONTENT_TYPE_FILTERS,
  adminClient,
  toSafeAdminErrorMessage,
  validateAdminContentEditInput,
} from "@/lib/admin";
import { isApiError } from "@/lib/api";
import type {
  AdminContentItem,
  AdminContentStatusFilter,
  AdminContentTypeFilter,
  PaginatedAdminContent,
} from "@/types/admin";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { EmptyState } from "../EmptyState";
import { useAuth } from "../AuthProvider";
import { formatAdminDateTime } from "./RoleBadge";

export function AdminContentView() {
  const { refreshSession } = useAuth();

  const [data, setData] = useState<PaginatedAdminContent | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] =
    useState<AdminContentStatusFilter>("all");
  const [typeFilter, setTypeFilter] = useState<AdminContentTypeFilter>("all");
  const [searchInput, setSearchInput] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [editingItem, setEditingItem] = useState<AdminContentItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [editSeoTitle, setEditSeoTitle] = useState("");
  const [editSeoDescription, setEditSeoDescription] = useState("");
  const [editRegion, setEditRegion] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editSuccess, setEditSuccess] = useState<string | null>(null);

  const handleRetry = useCallback(() => {
    setError(null);
    setLoading(true);
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;
    adminClient
      .listContent({
        status: statusFilter,
        type: typeFilter,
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
        setError(toSafeAdminErrorMessage(err, "content_list"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, refreshSession, reloadNonce, statusFilter, submittedSearch, typeFilter]);

  function openEditor(item: AdminContentItem) {
    setEditingItem(item);
    setEditTitle(item.title);
    setEditSummary(item.summary);
    setEditSeoTitle(item.seoTitle ?? "");
    setEditSeoDescription(item.seoDescription ?? "");
    setEditRegion(item.region ?? "");
    setEditError(null);
    setEditSuccess(null);
  }

  async function handleSaveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingItem) return;

    setEditError(null);
    setEditSuccess(null);

    const validation = validateAdminContentEditInput({
      title: editTitle,
      summary: editSummary,
      seoTitle: editSeoTitle,
      seoDescription: editSeoDescription,
      region: editRegion,
    });
    if (!validation.valid || !validation.data) {
      setEditError(validation.message || "Invalid metadata input.");
      return;
    }

    setEditBusy(true);
    try {
      await adminClient.updateContent(editingItem.id, validation.data);
      setEditSuccess(`Updated metadata for "${validation.data.title || editingItem.title}".`);
      setEditingItem(null);
      setLoading(true);
      setReloadNonce((prev) => prev + 1);
    } catch (err) {
      setEditError(toSafeAdminErrorMessage(err, "content_update"));
    } finally {
      setEditBusy(false);
    }
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setPage(1);
    setSubmittedSearch(searchInput.trim());
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-4 sm:p-5 space-y-4">
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
            Workflow Status
          </p>
          <div className="flex flex-wrap gap-1.5">
            {ADMIN_CONTENT_STATUS_FILTERS.map((st) => (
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
                {st.replace(/_/g, " ")}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-3">
          <select
            aria-label="Filter by format"
            value={typeFilter}
            onChange={(e) => {
              setLoading(true);
              setTypeFilter(e.target.value as AdminContentTypeFilter);
              setPage(1);
            }}
            className="border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-[13px] text-[#111827]"
          >
            {ADMIN_CONTENT_TYPE_FILTERS.map((type) => (
              <option key={type} value={type}>
                {type === "all" ? "All Formats" : type}
              </option>
            ))}
          </select>

          <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search content by title, summary, or topic..."
                className="w-full border border-[#E5E7EB] bg-[#FFFFFF] pl-9 pr-3 py-2 text-[13px] text-[#111827]"
              />
            </div>
            <button
              type="submit"
              className="border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF]"
            >
              Search
            </button>
          </form>
        </div>
      </section>

      {editSuccess && (
        <div
          role="status"
          className="border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-[13px] text-[#065F46]"
        >
          {editSuccess}
        </div>
      )}

      {/* Safe Metadata Editor Panel */}
      {editingItem && (
        <section className="border border-[#111827] bg-[#FFFFFF] p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-[#E5E7EB] pb-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#2563EB]">
                Safe Metadata Edit • Status Locked ({editingItem.status})
              </p>
              <h3 className="mt-1 font-serif text-[20px] font-medium text-[#111827]">
                {editingItem.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setEditingItem(null)}
              className="border border-[#E5E7EB] px-3 py-1 text-[12px] text-[#374151]"
            >
              Close
            </button>
          </div>

          <p className="text-[12px] text-[#6B7280]">
            Workflow state changes remain strictly governed by the Editorial Desk. Admins can safely refine public metadata here without bypassing editorial review.
          </p>

          {editError && (
            <div
              role="alert"
              className="border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-[12px] text-[#991B1B]"
            >
              {editError}
            </div>
          )}

          <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3">
            <label className="block text-[12px] font-medium text-[#374151]">
              Title
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                required
                className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
              />
            </label>
            <label className="block text-[12px] font-medium text-[#374151]">
              Summary
              <textarea
                rows={3}
                value={editSummary}
                onChange={(e) => setEditSummary(e.target.value)}
                required
                className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
              />
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="block text-[12px] font-medium text-[#374151]">
                Region
                <input
                  type="text"
                  value={editRegion}
                  onChange={(e) => setEditRegion(e.target.value)}
                  className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
                />
              </label>
              <label className="block text-[12px] font-medium text-[#374151]">
                SEO Title
                <input
                  type="text"
                  value={editSeoTitle}
                  onChange={(e) => setEditSeoTitle(e.target.value)}
                  className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
                />
              </label>
            </div>
            <label className="block text-[12px] font-medium text-[#374151]">
              SEO Description
              <input
                type="text"
                value={editSeoDescription}
                onChange={(e) => setEditSeoDescription(e.target.value)}
                className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
              />
            </label>
            <div className="flex gap-2 pt-2">
              <button
                type="submit"
                disabled={editBusy}
                className="border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] disabled:opacity-50"
              >
                {editBusy ? "Saving..." : "Save Metadata"}
              </button>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="border border-[#E5E7EB] px-4 py-2 text-[13px] font-medium text-[#374151]"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {loading && !data ? (
        <LoadingState message="Loading content inventory..." />
      ) : error ? (
        <ErrorState
          title="Unable to load content"
          message={error}
          onRetry={handleRetry}
        />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="No content items found"
          description="Adjust your status, format, or search filters to view items."
        />
      ) : (
        <section className="border border-[#E5E7EB] bg-[#FFFFFF] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B7280]">
                  <th className="px-4 py-3">Title &amp; Author</th>
                  <th className="px-4 py-3">Format</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] text-[13px]">
                {data.items.map((item) => (
                  <tr key={item.id} className="hover:bg-[#FAFAFA]">
                    <td className="px-4 py-3.5 max-w-md">
                      <p className="font-medium text-[#111827] line-clamp-1">
                        {item.title}
                      </p>
                      <p className="text-[12px] text-[#6B7280]">
                        {item.author?.name ?? "Unassigned"} • {item.slug}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 capitalize text-[12px] text-[#374151]">
                      {item.contentType}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex border border-[#E5E7EB] bg-[#F9FAFB] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#111827]">
                        {item.status.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-[12px] text-[#6B7280]">
                      {formatAdminDateTime(item.updatedAt)}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => openEditor(item)}
                        className="font-medium text-[#111827] hover:underline"
                      >
                        Edit Metadata
                      </button>
                      {item.status !== "draft" && (
                        <Link
                          href={`/editorial/submissions/${encodeURIComponent(item.id)}`}
                          className="font-medium text-[#2563EB] hover:underline"
                        >
                          Editorial
                        </Link>
                      )}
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
                {data.pagination.total} items)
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
