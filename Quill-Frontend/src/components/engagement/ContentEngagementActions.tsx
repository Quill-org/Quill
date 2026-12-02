"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bookmark, Heart } from "lucide-react";
import { sanitizeRedirectPath } from "@/lib/auth";
import type { EngagementTargetMeta } from "@/types/engagement";
import { useAuth } from "../AuthProvider";
import { useEngagement } from "../EngagementProvider";

interface ContentEngagementActionsProps {
  target: EngagementTargetMeta;
  variant?: "compact" | "detail";
}

export function ContentEngagementActions({
  target,
  variant = "compact",
}: ContentEngagementActionsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { status } = useAuth();
  const {
    isBookmarked,
    isFavorited,
    isPendingAction,
    ensureItemStatus,
    toggleBookmark,
    toggleFavorite,
  } = useEngagement();

  const [feedback, setFeedback] = useState<{
    kind: "status" | "error";
    text: string;
  } | null>(null);

  const idOrSlug = target.contentId || target.slug;
  const bookmarked =
    isBookmarked(target.contentType, idOrSlug) ||
    isBookmarked(target.contentType, target.slug);
  const favorited =
    isFavorited(target.contentType, idOrSlug) ||
    isFavorited(target.contentType, target.slug);

  const bookmarkPending =
    isPendingAction("bookmark", target.contentType, idOrSlug) ||
    isPendingAction("bookmark", target.contentType, target.slug);
  const favoritePending =
    isPendingAction("favorite", target.contentType, idOrSlug) ||
    isPendingAction("favorite", target.contentType, target.slug);

  useEffect(() => {
    if (variant === "detail" && status === "authenticated") {
      void ensureItemStatus(target.contentType, idOrSlug, target.slug);
    }
  }, [ensureItemStatus, idOrSlug, status, target.contentType, target.slug, variant]);

  function redirectToSignIn() {
    const safeReturn = sanitizeRedirectPath(pathname || "/", "/account");
    router.push(`/login?next=${encodeURIComponent(safeReturn)}`);
  }

  async function handleToggle(kind: "bookmark" | "favorite") {
    if (status === "loading") return;
    if (status !== "authenticated") {
      redirectToSignIn();
      return;
    }

    setFeedback(null);
    const result =
      kind === "bookmark"
        ? await toggleBookmark(target)
        : await toggleFavorite(target);

    if (result.message) {
      setFeedback({
        kind: result.ok ? "status" : "error",
        text: result.message,
      });
    }
  }

  if (variant === "compact") {
    return (
      <div className="mt-3 pt-2.5 border-t border-[#E5E7EB]/80">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={status === "loading" || bookmarkPending}
            aria-pressed={bookmarked}
            aria-label={
              bookmarked
                ? `Remove bookmark for ${target.title}`
                : `Bookmark ${target.title}`
            }
            onClick={() => void handleToggle("bookmark")}
            className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
              bookmarked
                ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                : "border-[#E5E7EB] bg-[#FFFFFF] text-[#6B7280] hover:border-[#111827] hover:text-[#111827]"
            }`}
          >
            <Bookmark
              className={`h-3 w-3 ${bookmarked ? "fill-current" : ""}`}
              aria-hidden="true"
            />
            <span>
              {bookmarkPending
                ? "Saving..."
                : bookmarked
                  ? "Saved"
                  : "Save"}
            </span>
          </button>

          <button
            type="button"
            disabled={status === "loading" || favoritePending}
            aria-pressed={favorited}
            aria-label={
              favorited
                ? `Remove favorite for ${target.title}`
                : `Favorite ${target.title}`
            }
            onClick={() => void handleToggle("favorite")}
            className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 ${
              favorited
                ? "border-[#2563EB] bg-[#2563EB] text-[#FFFFFF]"
                : "border-[#E5E7EB] bg-[#FFFFFF] text-[#6B7280] hover:border-[#2563EB] hover:text-[#2563EB]"
            }`}
          >
            <Heart
              className={`h-3 w-3 ${favorited ? "fill-current" : ""}`}
              aria-hidden="true"
            />
            <span>
              {favoritePending
                ? "Updating..."
                : favorited
                  ? "Favorited"
                  : "Favorite"}
            </span>
          </button>
        </div>

        {feedback && (
          <p
            role={feedback.kind === "error" ? "alert" : "status"}
            className={`mt-1.5 text-[11px] ${
              feedback.kind === "error" ? "text-[#991B1B]" : "text-[#6B7280]"
            }`}
          >
            {feedback.text}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="mt-5">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={status === "loading" || bookmarkPending}
          aria-pressed={bookmarked}
          onClick={() => void handleToggle("bookmark")}
          className={`inline-flex items-center gap-2 border px-3.5 py-2 text-[13px] font-medium transition-colors disabled:opacity-50 ${
            bookmarked
              ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
              : "border-[#E5E7EB] bg-[#FFFFFF] text-[#111827] hover:border-[#111827]"
          }`}
        >
          <Bookmark
            className={`h-3.5 w-3.5 ${bookmarked ? "fill-current" : ""}`}
            aria-hidden="true"
          />
          <span>
            {bookmarkPending
              ? "Updating..."
              : bookmarked
                ? "Bookmarked"
                : "Bookmark"}
          </span>
        </button>

        <button
          type="button"
          disabled={status === "loading" || favoritePending}
          aria-pressed={favorited}
          onClick={() => void handleToggle("favorite")}
          className={`inline-flex items-center gap-2 border px-3.5 py-2 text-[13px] font-medium transition-colors disabled:opacity-50 ${
            favorited
              ? "border-[#2563EB] bg-[#2563EB] text-[#FFFFFF]"
              : "border-[#E5E7EB] bg-[#FFFFFF] text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB]"
          }`}
        >
          <Heart
            className={`h-3.5 w-3.5 ${favorited ? "fill-current" : ""}`}
            aria-hidden="true"
          />
          <span>
            {favoritePending
              ? "Updating..."
              : favorited
                ? "Favorited"
                : "Favorite"}
          </span>
        </button>
      </div>

      {feedback && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`mt-2 text-[12px] ${
            feedback.kind === "error" ? "text-[#991B1B]" : "text-[#6B7280]"
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}
