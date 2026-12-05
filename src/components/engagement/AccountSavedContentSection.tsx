"use client";

import { useState } from "react";
import Link from "next/link";
import { Bookmark, Heart, Trash2 } from "lucide-react";
import type {
  EngagementFilterType,
  EngagementPaginationMeta,
  SavedEngagementItem,
} from "@/types/engagement";
import { useEngagement } from "../EngagementProvider";

const FILTER_OPTIONS: ReadonlyArray<{
  value: EngagementFilterType;
  label: string;
}> = [
  { value: "all", label: "All" },
  { value: "article", label: "Articles" },
  { value: "news", label: "News" },
  { value: "guide", label: "Guides" },
  { value: "opportunity", label: "Opportunities" },
];

function getSavedItemHref(item: SavedEngagementItem): string {
  return item.contentType === "opportunity"
    ? `/opportunities/${item.slug}`
    : `/articles/${item.slug}`;
}

function formatSavedTypeLabel(item: SavedEngagementItem): string {
  if (item.contentType === "opportunity") {
    return item.opportunityType
      ? item.opportunityType.charAt(0).toUpperCase() +
          item.opportunityType.slice(1)
      : "Opportunity";
  }
  return item.category || item.contentType;
}

function formatShortDate(raw: string): string {
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}

interface CollectionPanelProps {
  kind: "bookmark" | "favorite";
  title: string;
  emptyTitle: string;
  emptyDescription: string;
  items: SavedEngagementItem[];
  pagination: EngagementPaginationMeta | null;
  loading: boolean;
  error: string | null;
  activeFilter: EngagementFilterType;
  onFilterChange: (nextFilter: EngagementFilterType) => void;
  onPageChange: (nextPage: number) => void;
  onRemove: (id: string) => Promise<{ ok: boolean; message?: string }>;
  onRetry: () => void;
}

function SavedCollectionPanel({
  kind,
  title,
  emptyTitle,
  emptyDescription,
  items,
  pagination,
  loading,
  error,
  activeFilter,
  onFilterChange,
  onPageChange,
  onRemove,
  onRetry,
}: CollectionPanelProps) {
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filteredItems =
    activeFilter === "all"
      ? items
      : items.filter((item) => item.contentType === activeFilter);

  const Icon = kind === "bookmark" ? Bookmark : Heart;

  return (
    <section
      aria-labelledby={`saved-section-${kind}`}
      className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB] pb-4">
        <div className="flex items-center gap-2.5">
          <Icon className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
          <h2
            id={`saved-section-${kind}`}
            className="font-serif text-[22px] font-medium text-[#111827]"
          >
            {title}
          </h2>
          <span className="rounded-[4px] border border-[#E5E7EB] bg-[#FAFAF9] px-2 py-0.5 text-[12px] font-medium text-[#6B7280]">
            {pagination?.total ?? items.length}
          </span>
        </div>

        <div
          role="group"
          aria-label={`Filter ${title.toLowerCase()} by type`}
          className="flex flex-wrap gap-1.5"
        >
          {FILTER_OPTIONS.map((option) => {
            const active = activeFilter === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => onFilterChange(option.value)}
                className={`rounded-[8px] border px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer ${
                  active
                    ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                    : "border-[#E5E7EB] bg-[#FAFAF9] text-[#6B7280] hover:border-[#111827] hover:text-[#111827]"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="mt-4 border border-[#DC2626]/30 bg-[#FEF2F2] p-3 text-[13px] text-[#991B1B]"
        >
          {actionError}
        </div>
      )}

      {error ? (
        <div role="alert" className="mt-5 border border-[#E5E7EB] bg-[#FAFAF9] p-5">
          <p className="text-[13px] text-[#991B1B]">{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 inline-flex items-center border border-[#111827] bg-[#FFFFFF] px-3.5 py-1.5 text-[12px] font-medium text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : loading && items.length === 0 ? (
        <p className="mt-5 text-[13px] text-[#6B7280]">
          Loading {title.toLowerCase()}...
        </p>
      ) : filteredItems.length === 0 ? (
        <div className="mt-5 rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="font-serif text-[18px] font-medium text-[#111827]">
              {items.length === 0 ? emptyTitle : "No matching saved entries"}
            </p>
            <p className="mt-1 text-[13px] text-[#6B7280]">
              {items.length === 0
                ? emptyDescription
                : "Try switching the type filter to view other saved items."}
            </p>
          </div>
          {items.length === 0 && (
            <Link
              href="/"
              className="inline-flex h-8 shrink-0 items-center rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-[12px] font-medium text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors"
            >
              Browse Quill
            </Link>
          )}
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-[#E5E7EB]">
          {filteredItems.map((item) => (
            <li
              key={item.id}
              className="py-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[12px] font-medium text-[#6B7280]">
                  <span className="text-[#2563EB]">
                    {formatSavedTypeLabel(item)}
                  </span>
                  <span aria-hidden="true">&middot;</span>
                  <span>Saved {formatShortDate(item.savedAt)}</span>
                </div>
                <h3 className="mt-1 font-serif text-[19px] font-medium text-[#111827] leading-snug">
                  <Link
                    href={getSavedItemHref(item)}
                    className="hover:text-[#2563EB] transition-colors"
                  >
                    {item.title}
                  </Link>
                </h3>
                {item.summary && (
                  <p className="mt-1 text-[13px] text-[#6B7280] line-clamp-2">
                    {item.summary}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={removingId === item.id}
                onClick={async () => {
                  setActionError(null);
                  setRemovingId(item.id);
                  const res = await onRemove(item.id);
                  if (!res.ok && res.message) {
                    setActionError(res.message);
                  }
                  setRemovingId(null);
                }}
                aria-label={`Remove ${item.title}`}
                className="inline-flex shrink-0 items-center gap-1.5 border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#6B7280] hover:border-[#DC2626] hover:text-[#991B1B] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{removingId === item.id ? "Removing..." : "Remove"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="mt-5 pt-4 border-t border-[#E5E7EB] flex items-center justify-between text-[12px] text-[#6B7280]">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total}{" "}
            total)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={loading || pagination.page <= 1}
              onClick={() => onPageChange(pagination.page - 1)}
              className="border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1 font-medium text-[#111827] hover:border-[#111827] disabled:opacity-40 transition-colors cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={loading || pagination.page >= pagination.totalPages}
              onClick={() => onPageChange(pagination.page + 1)}
              className="border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1 font-medium text-[#111827] hover:border-[#111827] disabled:opacity-40 transition-colors cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function AccountSavedContentSection() {
  const {
    bookmarks,
    favorites,
    bookmarksPagination,
    favoritesPagination,
    loadingBookmarks,
    loadingFavorites,
    bookmarksError,
    favoritesError,
    removeBookmarkById,
    removeFavoriteById,
    reloadBookmarks,
    reloadFavorites,
  } = useEngagement();

  const [bookmarkFilter, setBookmarkFilter] =
    useState<EngagementFilterType>("all");
  const [favoriteFilter, setFavoriteFilter] =
    useState<EngagementFilterType>("all");

  return (
    <div className="space-y-6">
      <SavedCollectionPanel
        kind="bookmark"
        title="Saved for later"
        emptyTitle="You have no saved reads yet"
        emptyDescription="Use the Save button on any Quill story, dispatch, guide, or opportunity to read it later."
        items={bookmarks}
        pagination={bookmarksPagination}
        loading={loadingBookmarks}
        error={bookmarksError}
        activeFilter={bookmarkFilter}
        onFilterChange={(next) => {
          setBookmarkFilter(next);
          void reloadBookmarks({ type: next, page: 1, pageSize: 24 });
        }}
        onPageChange={(nextPage) =>
          void reloadBookmarks({
            type: bookmarkFilter,
            page: nextPage,
            pageSize: 24,
          })
        }
        onRemove={removeBookmarkById}
        onRetry={() =>
          void reloadBookmarks({ type: bookmarkFilter, page: 1, pageSize: 24 })
        }
      />

      <SavedCollectionPanel
        kind="favorite"
        title="Favorite reads"
        emptyTitle="You have no favorite reads yet"
        emptyDescription="Click Favorite on stories, guides, or opportunities you want to highlight."
        items={favorites}
        pagination={favoritesPagination}
        loading={loadingFavorites}
        error={favoritesError}
        activeFilter={favoriteFilter}
        onFilterChange={(next) => {
          setFavoriteFilter(next);
          void reloadFavorites({ type: next, page: 1, pageSize: 24 });
        }}
        onPageChange={(nextPage) =>
          void reloadFavorites({
            type: favoriteFilter,
            page: nextPage,
            pageSize: 24,
          })
        }
        onRemove={removeFavoriteById}
        onRetry={() =>
          void reloadFavorites({ type: favoriteFilter, page: 1, pageSize: 24 })
        }
      />
    </div>
  );
}
