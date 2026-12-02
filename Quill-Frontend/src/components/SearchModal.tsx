"use client";

import {
  RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { ArrowUpRight, Search, X } from "lucide-react";
import { isApiError, toSafeSearchErrorMessage } from "@/lib/api";
import { getQuillDataSource } from "@/lib/env";
import { searchContent, toServiceError } from "@/services";
import { AsyncViewState, SearchResults } from "@/types/service";

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  fallbackFocusRef?: RefObject<HTMLElement | null>;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const SEARCH_DEBOUNCE_MS = 250;

const EMPTY_RESULTS: SearchResults = {
  articles: [],
  opportunities: [],
  totalArticles: 0,
  totalOpportunities: 0,
};

export function SearchModal({
  isOpen,
  onClose,
  fallbackFocusRef,
}: SearchModalProps) {
  const isApiMode = getQuillDataSource() === "api";
  const [query, setQuery] = useState("");
  const [searchState, setSearchState] = useState<AsyncViewState<SearchResults>>({
    status: isApiMode ? "idle" : "loading",
    data: EMPTY_RESULTS,
    error: null,
  });

  const inputRef = useRef<HTMLInputElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const shouldRestoreFocusRef = useRef(true);

  const handleClose = useCallback(() => {
    shouldRestoreFocusRef.current = true;
    setQuery("");
    setSearchState({
      status: isApiMode ? "idle" : "loading",
      data: EMPTY_RESULTS,
      error: null,
    });
    onClose();
  }, [isApiMode, onClose]);

  const handleNavigate = useCallback(() => {
    shouldRestoreFocusRef.current = false;
    setQuery("");
    setSearchState({
      status: isApiMode ? "idle" : "loading",
      data: EMPTY_RESULTS,
      error: null,
    });
    onClose();
  }, [isApiMode, onClose]);

  useEffect(() => {
    if (!isOpen) return;

    shouldRestoreFocusRef.current = true;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    const fallbackElement = fallbackFocusRef?.current ?? null;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handleClose();
        return;
      }

      if (event.key === "Tab" && modalRef.current) {
        const focusable = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.getClientRects().length > 0);

        if (focusable.length === 0) {
          event.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;

        if (!modalRef.current.contains(active)) {
          event.preventDefault();
          first.focus();
          return;
        }

        if (event.shiftKey && active === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      clearTimeout(timer);
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);

      if (shouldRestoreFocusRef.current) {
        const previous = previousFocusRef.current;
        const target =
          previous && document.contains(previous) ? previous : fallbackElement;
        if (target && document.contains(target)) {
          target.focus();
        }
      }
    };
  }, [isOpen, handleClose, fallbackFocusRef]);

  useEffect(() => {
    if (!isOpen) return;

    const trimmed = query.trim();
    if (isApiMode && trimmed.length < 2) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    const delayMs = isApiMode ? SEARCH_DEBOUNCE_MS : 0;

    const debounceTimer = setTimeout(() => {
      searchContent({
        query,
        articleLimit: 5,
        opportunityLimit: 4,
        signal: controller.signal,
      })
        .then((results) => {
          if (cancelled) return;
          const isEmpty =
            results.articles.length === 0 && results.opportunities.length === 0;
          setSearchState({
            status: isEmpty ? "empty" : "success",
            data: results,
            error: null,
          });
        })
        .catch((error: unknown) => {
          if (cancelled || (isApiError(error) && error.code === "ABORTED")) {
            return;
          }
          setSearchState({
            status: "error",
            data: EMPTY_RESULTS,
            error: toServiceError(error),
          });
        });
    }, delayMs);

    return () => {
      cancelled = true;
      clearTimeout(debounceTimer);
      controller.abort();
    };
  }, [isOpen, isApiMode, query]);

  if (!isOpen) return null;

  const normalized = query.trim();
  const isWaitingForMinQuery = isApiMode && normalized.length < 2;
  const matchingArticles = isWaitingForMinQuery ? [] : searchState.data.articles;
  const matchingOpportunities = isWaitingForMinQuery
    ? []
    : searchState.data.opportunities;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#111827]/35 flex items-start justify-center px-4 pt-12 sm:pt-20 pb-8 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Search Quill"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        ref={modalRef}
        className="w-full max-w-2xl border border-[#E5E7EB] bg-[#FFFFFF]"
      >
        <div className="flex items-center gap-3 border-b border-[#E5E7EB] px-4 sm:px-5 py-3.5">
          <Search className="h-4 w-4 text-[#6B7280] shrink-0" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => {
              const nextValue = e.target.value;
              setQuery(nextValue);
              if (isApiMode && nextValue.trim().length < 2) {
                setSearchState({
                  status: "idle",
                  data: EMPTY_RESULTS,
                  error: null,
                });
              } else {
                setSearchState((prev) => ({
                  ...prev,
                  status: "loading",
                  error: null,
                }));
              }
            }}
            placeholder="Search news, fellowships, scholarships, guides..."
            className="w-full bg-transparent text-[15px] text-[#111827] placeholder:text-[#6B7280] focus:outline-none"
            aria-label="Search Quill archive"
          />
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex h-8 w-8 items-center justify-center text-[#6B7280] hover:text-[#111827] transition-colors shrink-0"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto divide-y divide-[#E5E7EB]">
          {searchState.status === "error" && !isWaitingForMinQuery ? (
            <div className="p-5" role="alert">
              <p className="text-[14px] text-[#111827] font-medium">
                Search is temporarily unavailable
              </p>
              <p className="mt-1 text-[13px] text-[#6B7280]">
                {toSafeSearchErrorMessage(searchState.error ?? {})}
              </p>
            </div>
          ) : isWaitingForMinQuery ? (
            <div className="p-5">
              <p className="text-[14px] text-[#6B7280]">
                {normalized.length === 0
                  ? "Type at least 2 characters to search articles, dispatches, guides, and opportunities."
                  : "Enter one more character (minimum 2 characters) to search."}
              </p>
            </div>
          ) : (
            <>
              <div className="p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
                    {normalized ? "Matching Articles" : "Recent Editorial"}
                  </p>
                  <span className="text-[12px] text-[#6B7280]">
                    {searchState.status === "loading" &&
                    matchingArticles.length === 0
                      ? "Searching..."
                      : `${matchingArticles.length} shown`}
                  </span>
                </div>

                {matchingArticles.length > 0 ? (
                  <ul className="divide-y divide-[#E5E7EB]">
                    {matchingArticles.map((article) => (
                      <li key={article.slug}>
                        <Link
                          href={`/articles/${article.slug}`}
                          onClick={handleNavigate}
                          className="group flex items-start justify-between gap-4 py-3"
                        >
                          <div>
                            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#2563EB]">
                              {article.category}
                              {article.region ? ` · ${article.region}` : ""}
                            </span>
                            <h3 className="mt-1 font-serif text-[18px] leading-[1.3] text-[#111827] group-hover:text-[#2563EB] transition-colors">
                              {article.title}
                            </h3>
                            <p className="mt-1 text-[12px] text-[#6B7280]">
                              {article.publishedAt} · {article.readingTime}
                            </p>
                          </div>
                          <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-[#6B7280] group-hover:text-[#2563EB]" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : searchState.status === "loading" ? (
                  <p className="py-3 text-[14px] text-[#6B7280]">
                    Searching archive...
                  </p>
                ) : (
                  <p className="py-3 text-[14px] text-[#6B7280]">
                    No articles matched &ldquo;{query}&rdquo;.
                  </p>
                )}
              </div>

              <div className="p-4 sm:p-5 bg-[#FAFAF9]">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
                    {normalized
                      ? "Matching Opportunities"
                      : "Open Opportunities"}
                  </p>
                  <Link
                    href="/opportunities"
                    onClick={handleNavigate}
                    className="text-[12px] font-medium text-[#2563EB] hover:underline"
                  >
                    All opportunities
                  </Link>
                </div>

                {matchingOpportunities.length > 0 ? (
                  <ul className="divide-y divide-[#E5E7EB]">
                    {matchingOpportunities.map((opp) => (
                      <li key={opp.slug}>
                        <Link
                          href={`/opportunities/${opp.slug}`}
                          onClick={handleNavigate}
                          className="group flex items-start justify-between gap-4 py-3"
                        >
                          <div>
                            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
                              {opp.type} · Deadline {opp.deadline}
                            </span>
                            <h3 className="mt-0.5 text-[15px] font-medium text-[#111827] group-hover:text-[#2563EB] transition-colors">
                              {opp.title}
                            </h3>
                            <p className="text-[12px] text-[#6B7280]">
                              {opp.organization}
                            </p>
                          </div>
                          <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-[#6B7280] group-hover:text-[#2563EB]" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : searchState.status === "loading" ? (
                  <p className="py-2 text-[14px] text-[#6B7280]">
                    Searching opportunities...
                  </p>
                ) : (
                  <p className="py-2 text-[14px] text-[#6B7280]">
                    No opportunities matched &ldquo;{query}&rdquo;.
                  </p>
                )}
              </div>
            </>
          )}
        </div>

        <div className="border-t border-[#E5E7EB] bg-[#FFFFFF] px-4 sm:px-5 py-2.5 flex items-center justify-between text-[12px] text-[#6B7280]">
          <span>
            {isApiMode
              ? "Live editorial archive search"
              : "Local index preview (frontend placeholder)"}
          </span>
          <span>Press Esc to close</span>
        </div>
      </div>
    </div>
  );
}
