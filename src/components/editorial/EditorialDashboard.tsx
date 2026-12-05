"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Search } from "lucide-react";
import { editorialClient, toSafeEditorialErrorMessage } from "@/lib/editorial";
import { isApiError } from "@/lib/api";
import type {
  EditorialStatusFilter,
  EditorialTypeFilter,
  PaginatedEditorialQueue,
} from "@/types/editorial";
import type { WriterContentType, WriterDraftStatus } from "@/types/writer";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { EmptyState } from "../EmptyState";
import { useAuth } from "../AuthProvider";

const STATUS_TABS: ReadonlyArray<{
  value: EditorialStatusFilter;
  label: string;
}> = [
  { value: "all", label: "All Submissions" },
  { value: "submitted", label: "Submitted" },
  { value: "in_review", label: "In Review" },
  { value: "revision_requested", label: "Revision Requested" },
  { value: "approved", label: "Approved" },
  { value: "published", label: "Published" },
  { value: "archived", label: "Archived" },
];

const TYPE_OPTIONS: ReadonlyArray<{
  value: EditorialTypeFilter;
  label: string;
}> = [
  { value: "all", label: "All Formats" },
  { value: "article", label: "Articles" },
  { value: "news", label: "News" },
  { value: "guide", label: "Guides" },
  { value: "discover", label: "Discover" },
];

const TYPE_LABELS: Record<WriterContentType, string> = {
  article: "Article",
  news: "News",
  guide: "Guide",
  discover: "Discover",
};

const STATUS_STYLES: Record<WriterDraftStatus, string> = {
  draft: "border-[#E5E7EB] bg-[#F9FAFB] text-[#374151]",
  submitted: "border-[#BFDBFE] bg-[#EFF6FF] text-[#1E40AF]",
  in_review: "border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3]",
  revision_requested: "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]",
  approved: "border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]",
  published: "border-[#111827] bg-[#111827] text-[#FFFFFF]",
  archived: "border-[#E5E7EB] bg-[#F3F4F6] text-[#4B5563]",
  review: "border-[#C7D2FE] bg-[#EEF2FF] text-[#3730A3]",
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

export function formatEditorialStatusLabel(status: string): string {
  return status.replace(/_/g, " ");
}

export function EditorialDashboard() {
  const { refreshSession } = useAuth();

  const [data, setData] = useState<PaginatedEditorialQueue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] =
    useState<EditorialStatusFilter>("all");
  const [typeFilter, setTypeFilter] = useState<EditorialTypeFilter>("all");
  const [assignedToMe, setAssignedToMe] = useState(false);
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
    editorialClient
      .listQueue({
        status: statusFilter,
        type: typeFilter,
        assignedToMe,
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
        setError(toSafeEditorialErrorMessage(err, "queue"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    assignedToMe,
    page,
    refreshSession,
    reloadNonce,
    statusFilter,
    submittedSearch,
    typeFilter,
  ]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setPage(1);
    setSubmittedSearch(searchInput.trim());
  }

  return (
    <div className="space-y-6">
      {/* Queue Summary Strip */}
      {data && (
        <section
          aria-label="Editorial queue summary"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3"
        >
          {[
            { label: "Submitted", count: data.summary.submittedCount, filter: "submitted" as const },
            { label: "In Review", count: data.summary.inReviewCount, filter: "in_review" as const },
            { label: "Revisions", count: data.summary.revisionRequestedCount, filter: "revision_requested" as const },
            { label: "Approved", count: data.summary.approvedCount, filter: "approved" as const },
            { label: "Published", count: data.summary.publishedCount, filter: "published" as const },
            { label: "Archived", count: data.summary.archivedCount, filter: "archived" as const },
          ].map((item) => (
            <button
              key={item.filter}
              type="button"
              onClick={() => {
                setLoading(true);
                setPage(1);
                setStatusFilter(item.filter);
              }}
              className={`border p-4 text-left transition-colors ${
                statusFilter === item.filter
                  ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                  : "border-[#E5E7EB] bg-[#FFFFFF] text-[#111827] hover:border-[#111827]"
              }`}
            >
              <p
                className={`text-[11px] font-semibold uppercase tracking-[0.12em] ${
                  statusFilter === item.filter
                    ? "text-[#E5E7EB]"
                    : "text-[#6B7280]"
                }`}
              >
                {item.label}
              </p>
              <p className="mt-1 font-serif text-[26px] font-medium">
                {item.count}
              </p>
            </button>
          ))}
        </section>
      )}

      {/* Filter & Search Bar */}
      <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filter queue by workflow status"
            className="flex flex-wrap gap-1.5"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => {
                    setLoading(true);
                    setPage(1);
                    setStatusFilter(tab.value);
                  }}
                  className={`border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                    active
                      ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                      : "border-[#E5E7EB] bg-[#FFFFFF] text-[#4B5563] hover:border-[#111827] hover:text-[#111827]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-[13px] text-[#4B5563] cursor-pointer">
              <input
                type="checkbox"
                checked={assignedToMe}
                onChange={(event) => {
                  setLoading(true);
                  setPage(1);
                  setAssignedToMe(event.target.checked);
                }}
                className="h-4 w-4 border-[#E5E7EB]"
              />
              <span>Assigned to me</span>
            </label>

            <select
              aria-label="Filter queue by content format"
              value={typeFilter}
              onChange={(event) => {
                setLoading(true);
                setPage(1);
                setTypeFilter(event.target.value as EditorialTypeFilter);
              }}
              className="border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none"
            >
              {TYPE_OPTIONS.map((option) => (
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
              aria-label="Search editorial submissions"
              placeholder="Search submissions by title, summary, or slug..."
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
          {(submittedSearch ||
            statusFilter !== "all" ||
            typeFilter !== "all" ||
            assignedToMe) && (
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setStatusFilter("all");
                setTypeFilter("all");
                setAssignedToMe(false);
                setSearchInput("");
                setSubmittedSearch("");
                setPage(1);
              }}
              className="border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[13px] text-[#6B7280] hover:border-[#111827] hover:text-[#111827] transition-colors"
            >
              Reset
            </button>
          )}
        </form>
      </section>

      {loading ? (
        <LoadingState message="Loading editorial queue..." />
      ) : error ? (
        <ErrorState
          title="Unable to load editorial queue"
          message={error}
          onRetry={handleRetry}
        />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title="No editorial submissions found"
          description="No submissions match your active workflow filters. Private writer drafts remain hidden until contributors submit them for review."
        />
      ) : (
        <div className="space-y-4">
          {data.items.map((item) => (
            <article
              key={item.id}
              className="border border-[#E5E7EB] bg-[#FFFFFF] p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em]">
                    <span className="text-[#2563EB]">
                      {TYPE_LABELS[item.contentType]}
                    </span>
                    <span
                      className={`border px-2 py-0.5 text-[10px] ${
                        STATUS_STYLES[item.status]
                      }`}
                    >
                      {formatEditorialStatusLabel(item.status)}
                    </span>
                    {item.latestReview && (
                      <span className="text-[#6B7280]">
                        Round #{item.latestReview.roundNumber}
                      </span>
                    )}
                    {item.categoryName && (
                      <span className="text-[#6B7280]">{item.categoryName}</span>
                    )}
                    {item.region && (
                      <span className="text-[#6B7280]">{item.region}</span>
                    )}
                  </div>

                  <h2 className="mt-2 font-serif text-[22px] font-medium text-[#111827] leading-snug">
                    <Link
                      href={`/editorial/submissions/${item.id}`}
                      className="hover:text-[#2563EB] transition-colors"
                    >
                      {item.title}
                    </Link>
                  </h2>

                  <p className="mt-1.5 text-[14px] leading-relaxed text-[#4B5563] line-clamp-2">
                    {item.summary}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#6B7280]">
                    <span>
                      By{" "}
                      <strong className="font-medium text-[#111827]">
                        {item.author?.name ??
                          item.writerUser?.name ??
                          "Contributor"}
                      </strong>
                    </span>
                    {item.assignedReviewer && (
                      <span className="inline-flex items-center gap-1 text-[#3730A3]">
                        <CheckCircle2
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        Reviewer: {item.assignedReviewer.name}
                      </span>
                    )}
                    <span>Updated {formatDateTime(item.updatedAt)}</span>
                    <span>{item.readingTimeMinutes} min read</span>
                  </div>
                </div>

                <Link
                  href={`/editorial/submissions/${item.id}`}
                  className="inline-flex items-center gap-2 border border-[#111827] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#111827] hover:bg-[#111827] hover:text-[#FFFFFF] transition-colors"
                >
                  <span>Open Submission</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}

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
