"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FilePlus2, PencilLine, Search, Trash2 } from "lucide-react";
import { toSafeWriterErrorMessage, writerClient } from "@/lib/writer";
import { isApiError } from "@/lib/api";
import type {
  PaginatedWriterDrafts,
  WriterContentType,
  WriterContentTypeFilter,
  WriterDraft,
  WriterDraftStatus,
  WriterDraftStatusFilter,
  WriterProfile,
} from "@/types/writer";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { EmptyState } from "../EmptyState";
import { useAuth } from "../AuthProvider";
import { WriterNav } from "./WriterNav";

const TYPE_OPTIONS: ReadonlyArray<{
  value: WriterContentTypeFilter;
  label: string;
}> = [
  { value: "all", label: "All Types" },
  { value: "article", label: "Articles" },
  { value: "news", label: "News" },
  { value: "guide", label: "Guides" },
  { value: "discover", label: "Discover" },
];

const STATUS_OPTIONS: ReadonlyArray<{
  value: WriterDraftStatusFilter;
  label: string;
}> = [
  { value: "all", label: "All Statuses" },
  { value: "draft", label: "Draft" },
  { value: "submitted", label: "Submitted" },
  { value: "in_review", label: "In Review" },
  { value: "revision_requested", label: "Revision Requested" },
  { value: "approved", label: "Approved" },
  { value: "published", label: "Published" },
  { value: "archived", label: "Archived" },
];

const TYPE_LABELS: Record<WriterContentType, string> = {
  article: "Article",
  news: "News",
  guide: "Guide",
  discover: "Discover",
};

const STATUS_STYLES: Record<WriterDraftStatus, string> = {
  draft: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]",
  submitted: "border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3]",
  in_review: "border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3]",
  revision_requested: "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]",
  approved: "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]",
  published: "border-[#111827] bg-[#111827] text-[#FFFFFF]",
  archived: "border-[#E5E7EB] bg-[#F3F4F6] text-[#4B5563]",
  review: "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]",
};

function formatDateTime(raw: string): string {
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(parsed);
}

export function WriterDashboard() {
  const { refreshSession } = useAuth();

  const [profile, setProfile] = useState<WriterProfile | null>(null);
  const [data, setData] = useState<PaginatedWriterDrafts | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<WriterContentTypeFilter>("all");
  const [statusFilter, setStatusFilter] =
    useState<WriterDraftStatusFilter>("all");
  const [searchInput, setSearchInput] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const deletingRef = useRef(false);

  const handleRetry = useCallback(() => {
    setError(null);
    setLoading(true);
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;

    Promise.all([
      writerClient.getProfile(),
      writerClient.listDrafts({
        type: typeFilter,
        status: statusFilter,
        q: submittedSearch || undefined,
        page,
        pageSize: 20,
      }),
    ])
      .then(([profileData, draftsData]) => {
        if (!active) return;
        setProfile(profileData);
        setData(draftsData);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (isApiError(err) && (err.status === 401 || err.status === 403)) {
          void refreshSession({ authoritative: true });
        }
        setError(toSafeWriterErrorMessage(err, "list"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, refreshSession, reloadNonce, statusFilter, submittedSearch, typeFilter]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setPage(1);
    setSubmittedSearch(searchInput.trim());
  }

  async function handleConfirmDelete(draft: WriterDraft) {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeletingId(draft.id);
    setActionError(null);
    setActionMessage(null);

    try {
      await writerClient.deleteDraft(draft.id);
      setConfirmDeleteId(null);
      setActionMessage(`Deleted draft "${draft.title}".`);
      setLoading(true);
      setReloadNonce((prev) => prev + 1);
    } catch (err) {
      if (isApiError(err) && (err.status === 401 || err.status === 403)) {
        void refreshSession({ authoritative: true });
      }
      setActionError(toSafeWriterErrorMessage(err, "delete"));
    } finally {
      deletingRef.current = false;
      setDeletingId(null);
    }
  }

  return (
    <div>
      <WriterNav />

      {profile && (
        <section className="mb-8 border border-[#E5E7EB] bg-[#FFFFFF] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
                Active Byline
              </p>
              <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
                <h2 className="font-serif text-[22px] font-medium text-[#111827]">
                  {profile.name}
                </h2>
                {profile.roleTitle && (
                  <span className="text-[13px] text-[#6B7280]">
                    {profile.roleTitle}
                  </span>
                )}
              </div>
              {data && (
                <p className="mt-1.5 text-[13px] text-[#6B7280]">
                  <span className="font-medium text-[#111827]">
                    {data.summary.draftCount}
                  </span>{" "}
                  {data.summary.draftCount === 1 ? "draft" : "drafts"}
                  {" · "}
                  <span className="font-medium text-[#111827]">
                    {data.summary.submittedCount + data.summary.inReviewCount}
                  </span>{" "}
                  in review
                  {data.summary.revisionRequestedCount > 0 && (
                    <>
                      {" · "}
                      <span className="font-medium text-[#92400E]">
                        {data.summary.revisionRequestedCount} revision requested
                      </span>
                    </>
                  )}
                  {" · "}
                  <span className="font-medium text-[#111827]">
                    {data.summary.publishedCount}
                  </span>{" "}
                  published
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/writer/profile"
                className="inline-flex items-center border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[13px] font-medium text-[#111827] hover:border-[#111827] transition-colors"
              >
                Edit Byline
              </Link>
              <Link
                href="/writer/drafts/new"
                className="inline-flex items-center gap-2 border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
              >
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                <span>New Draft</span>
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* Filters & Search */}
      <section className="mb-6 border border-[#E5E7EB] bg-[#FFFFFF] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by content type">
            {TYPE_OPTIONS.map((option) => {
              const active = typeFilter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    setPage(1);
                    setTypeFilter(option.value);
                  }}
                  className={`border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                    active
                      ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                      : "border-[#E5E7EB] bg-[#FFFFFF] text-[#4B5563] hover:border-[#111827] hover:text-[#111827]"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="writer-status-filter"
              className="text-[12px] font-medium text-[#6B7280]"
            >
              Status
            </label>
            <select
              id="writer-status-filter"
              value={statusFilter}
              onChange={(event) => {
                setLoading(true);
                setPage(1);
                setStatusFilter(event.target.value as WriterDraftStatusFilter);
              }}
              className="border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none"
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search your drafts"
              placeholder="Search your drafts by title, summary, or slug..."
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              className="w-full border border-[#E5E7EB] bg-[#FFFFFF] pl-9 pr-3.5 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="border border-[#111827] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#111827] hover:bg-[#111827] hover:text-[#FFFFFF] transition-colors"
          >
            Search
          </button>
          {submittedSearch && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setSubmittedSearch("");
                setPage(1);
                setLoading(true);
              }}
              className="border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[13px] text-[#6B7280] hover:border-[#111827] hover:text-[#111827] transition-colors"
            >
              Clear
            </button>
          )}
        </form>
      </section>

      {actionMessage && (
        <div
          role="status"
          className="mb-6 border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-[13px] text-[#1E40AF]"
        >
          {actionMessage}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="mb-6 border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
        >
          {actionError}
        </div>
      )}

      {loading ? (
        <LoadingState message="Loading your writer drafts..." />
      ) : error ? (
        <ErrorState
          title="Unable to load writer workspace"
          message={error}
          onRetry={handleRetry}
        />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="No drafts match these filters"
          description={
            typeFilter === "all" && statusFilter === "all" && !submittedSearch
              ? "Start your first article, news dispatch, guide, or Discover piece. New drafts remain private until editorial workflows are introduced."
              : "Try clearing your search query or switching your type and status filters."
          }
          actionLabel={
            typeFilter === "all" && statusFilter === "all" && !submittedSearch
              ? undefined
              : "Reset filters"
          }
          onAction={
            typeFilter === "all" && statusFilter === "all" && !submittedSearch
              ? undefined
              : () => {
                  setLoading(true);
                  setTypeFilter("all");
                  setStatusFilter("all");
                  setSearchInput("");
                  setSubmittedSearch("");
                  setPage(1);
                }
          }
        />
      ) : (
        <div className="space-y-4">
          {data.items.map((draft) => {
            const isConfirming = confirmDeleteId === draft.id;
            const isDeleting = deletingId === draft.id;

            return (
              <article
                key={draft.id}
                className="border border-[#E5E7EB] bg-[#FFFFFF] p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em]">
                      <span className="text-[#2563EB]">
                        {TYPE_LABELS[draft.contentType]}
                      </span>
                      <span
                        className={`border px-2 py-0.5 text-[10px] ${
                          STATUS_STYLES[draft.status]
                        }`}
                      >
                        {draft.status.replace(/_/g, " ")}
                      </span>
                      {draft.categoryName && (
                        <span className="text-[#6B7280]">
                          {draft.categoryName}
                        </span>
                      )}
                      {draft.region && (
                        <span className="text-[#6B7280]">{draft.region}</span>
                      )}
                    </div>

                    <h3 className="mt-2 font-serif text-[22px] font-medium text-[#111827] leading-snug">
                      <Link
                        href={`/writer/drafts/${draft.id}`}
                        className="hover:text-[#2563EB] transition-colors"
                      >
                        {draft.title}
                      </Link>
                    </h3>

                    <p className="mt-1.5 text-[14px] leading-relaxed text-[#4B5563] line-clamp-2">
                      {draft.summary}
                    </p>

                    {draft.status === "revision_requested" &&
                      draft.latestReview?.feedback && (
                        <div className="mt-3 border-l-2 border-[#92400E] bg-[#FFFBEB] px-3.5 py-2 text-[12px] text-[#92400E]">
                          <span className="font-semibold">
                            Editorial Feedback (Round #
                            {draft.latestReview.roundNumber}):
                          </span>{" "}
                          {draft.latestReview.feedback}
                        </div>
                      )}

                    <p className="mt-3 text-[12px] text-[#6B7280]">
                      Updated {formatDateTime(draft.updatedAt)} ·{" "}
                      {draft.readingTimeMinutes} min read · /{draft.slug}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/writer/drafts/${draft.id}`}
                      className="inline-flex items-center gap-1.5 border border-[#111827] bg-[#FFFFFF] px-3.5 py-2 text-[13px] font-medium text-[#111827] hover:bg-[#111827] hover:text-[#FFFFFF] transition-colors"
                    >
                      <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {draft.status === "revision_requested"
                          ? "Revise & Resubmit"
                          : draft.isEditable
                            ? "Edit Draft"
                            : "View"}
                      </span>
                    </Link>

                    {draft.canDelete && !isConfirming && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(draft.id);
                          setActionError(null);
                        }}
                        className="inline-flex items-center gap-1.5 border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-[13px] font-medium text-[#6B7280] hover:border-[#991B1B] hover:text-[#991B1B] transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    )}

                    {draft.canDelete && isConfirming && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => {
                            void handleConfirmDelete(draft);
                          }}
                          className="border border-[#991B1B] bg-[#991B1B] px-3 py-2 text-[12px] font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-50"
                        >
                          {isDeleting ? "Deleting..." : "Confirm Delete"}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                          className="border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-[12px] font-medium text-[#4B5563] hover:border-[#111827]"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}

          {data.pagination.totalPages > 1 && (
            <div className="pt-4 flex items-center justify-between border-t border-[#E5E7EB]">
              <p className="text-[13px] text-[#6B7280]">
                Page {data.pagination.page} of {data.pagination.totalPages} (
                {data.pagination.total} items)
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => {
                    setLoading(true);
                    setPage((prev) => Math.max(1, prev - 1));
                  }}
                  className="border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-1.5 text-[13px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= data.pagination.totalPages}
                  onClick={() => {
                    setLoading(true);
                    setPage((prev) => prev + 1);
                  }}
                  className="border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-1.5 text-[13px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
