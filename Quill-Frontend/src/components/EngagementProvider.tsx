"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createQuillEngagementClient,
  toSafeEngagementErrorMessage,
} from "@/lib/engagement";
import { getQuillDataSource } from "@/lib/env";
import type {
  EngagementContentType,
  EngagementListParams,
  EngagementPaginationMeta,
  EngagementTargetMeta,
  SavedEngagementItem,
  SubmitReportInput,
  SubmitReportResult,
} from "@/types/engagement";
import { useAuth } from "./AuthProvider";

export interface EngagementActionOutcome {
  ok: boolean;
  saved?: boolean;
  message?: string;
}

export interface EngagementContextValue {
  bookmarks: SavedEngagementItem[];
  favorites: SavedEngagementItem[];
  bookmarksPagination: EngagementPaginationMeta | null;
  favoritesPagination: EngagementPaginationMeta | null;
  loadingBookmarks: boolean;
  loadingFavorites: boolean;
  bookmarksError: string | null;
  favoritesError: string | null;
  isBookmarked: (contentType: EngagementContentType, idOrSlug: string) => boolean;
  isFavorited: (contentType: EngagementContentType, idOrSlug: string) => boolean;
  isPendingAction: (
    kind: "bookmark" | "favorite",
    contentType: EngagementContentType,
    idOrSlug: string
  ) => boolean;
  ensureItemStatus: (
    contentType: EngagementContentType,
    idOrSlug: string,
    slug?: string
  ) => Promise<void>;
  toggleBookmark: (meta: EngagementTargetMeta) => Promise<EngagementActionOutcome>;
  toggleFavorite: (meta: EngagementTargetMeta) => Promise<EngagementActionOutcome>;
  removeBookmarkById: (id: string) => Promise<EngagementActionOutcome>;
  removeFavoriteById: (id: string) => Promise<EngagementActionOutcome>;
  reloadBookmarks: (params?: EngagementListParams) => Promise<void>;
  reloadFavorites: (params?: EngagementListParams) => Promise<void>;
  submitReport: (input: SubmitReportInput) => Promise<SubmitReportResult>;
}

const EngagementContext = createContext<EngagementContextValue | null>(null);

function makeKey(
  contentType: EngagementContentType,
  idOrSlug: string
): string {
  return `${contentType}:${idOrSlug.trim()}`;
}

export function EngagementProvider({ children }: { children: ReactNode }) {
  const { status, isMockPreview } = useAuth();
  const isAuthenticated = status === "authenticated";

  const client = useMemo(
    () =>
      createQuillEngagementClient({
        resolveDataSource: () =>
          isMockPreview ? "mock" : getQuillDataSource(),
      }),
    [isMockPreview]
  );

  const [bookmarks, setBookmarks] = useState<SavedEngagementItem[]>([]);
  const [favorites, setFavorites] = useState<SavedEngagementItem[]>([]);
  const [bookmarksPagination, setBookmarksPagination] =
    useState<EngagementPaginationMeta | null>(null);
  const [favoritesPagination, setFavoritesPagination] =
    useState<EngagementPaginationMeta | null>(null);
  const [loadingBookmarks, setLoadingBookmarks] = useState(false);
  const [loadingFavorites, setLoadingFavorites] = useState(false);
  const [bookmarksError, setBookmarksError] = useState<string | null>(null);
  const [favoritesError, setFavoritesError] = useState<string | null>(null);

  const [bookmarkIdsByKey, setBookmarkIdsByKey] = useState<
    Record<string, string>
  >({});
  const [favoriteIdsByKey, setFavoriteIdsByKey] = useState<
    Record<string, string>
  >({});
  const [pendingKeys, setPendingKeys] = useState<Record<string, boolean>>({});
  const inFlightRef = useRef<Set<string>>(new Set());

  const indexSavedList = useCallback((items: SavedEngagementItem[]) => {
    const next: Record<string, string> = {};
    for (const item of items) {
      next[makeKey(item.contentType, item.contentId)] = item.id;
      next[makeKey(item.contentType, item.slug)] = item.id;
    }
    return next;
  }, []);

  const reloadBookmarks = useCallback(
    async (params: EngagementListParams = { pageSize: 50 }) => {
      if (!isAuthenticated) return;
      setLoadingBookmarks(true);
      setBookmarksError(null);
      try {
        const res = await client.listBookmarks(params);
        setBookmarks(res.items);
        setBookmarksPagination(res.pagination);
        setBookmarkIdsByKey((prev) => ({
          ...prev,
          ...indexSavedList(res.items),
        }));
      } catch (err) {
        setBookmarksError(toSafeEngagementErrorMessage(err, "list"));
      } finally {
        setLoadingBookmarks(false);
      }
    },
    [client, indexSavedList, isAuthenticated]
  );

  const reloadFavorites = useCallback(
    async (params: EngagementListParams = { pageSize: 50 }) => {
      if (!isAuthenticated) return;
      setLoadingFavorites(true);
      setFavoritesError(null);
      try {
        const res = await client.listFavorites(params);
        setFavorites(res.items);
        setFavoritesPagination(res.pagination);
        setFavoriteIdsByKey((prev) => ({
          ...prev,
          ...indexSavedList(res.items),
        }));
      } catch (err) {
        setFavoritesError(toSafeEngagementErrorMessage(err, "list"));
      } finally {
        setLoadingFavorites(false);
      }
    },
    [client, indexSavedList, isAuthenticated]
  );

  useEffect(() => {
    if (status !== "authenticated") {
      return;
    }

    let cancelled = false;

    Promise.allSettled([
      client.listBookmarks({ pageSize: 50 }),
      client.listFavorites({ pageSize: 50 }),
    ]).then(([bRes, fRes]) => {
      if (cancelled) return;
      if (bRes.status === "fulfilled") {
        setBookmarks(bRes.value.items);
        setBookmarksPagination(bRes.value.pagination);
        setBookmarkIdsByKey(indexSavedList(bRes.value.items));
        setBookmarksError(null);
      } else {
        setBookmarksError(toSafeEngagementErrorMessage(bRes.reason, "list"));
      }

      if (fRes.status === "fulfilled") {
        setFavorites(fRes.value.items);
        setFavoritesPagination(fRes.value.pagination);
        setFavoriteIdsByKey(indexSavedList(fRes.value.items));
        setFavoritesError(null);
      } else {
        setFavoritesError(toSafeEngagementErrorMessage(fRes.reason, "list"));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [client, indexSavedList, status]);

  const isBookmarked = useCallback(
    (contentType: EngagementContentType, idOrSlug: string) =>
      isAuthenticated &&
      Boolean(bookmarkIdsByKey[makeKey(contentType, idOrSlug)]),
    [bookmarkIdsByKey, isAuthenticated]
  );

  const isFavorited = useCallback(
    (contentType: EngagementContentType, idOrSlug: string) =>
      isAuthenticated &&
      Boolean(favoriteIdsByKey[makeKey(contentType, idOrSlug)]),
    [favoriteIdsByKey, isAuthenticated]
  );

  const isPendingAction = useCallback(
    (
      kind: "bookmark" | "favorite",
      contentType: EngagementContentType,
      idOrSlug: string
    ) => Boolean(pendingKeys[`${kind}:${makeKey(contentType, idOrSlug)}`]),
    [pendingKeys]
  );

  const ensureItemStatus = useCallback(
    async (
      contentType: EngagementContentType,
      idOrSlug: string,
      slug?: string
    ) => {
      if (!isAuthenticated) return;
      const key = makeKey(contentType, idOrSlug);
      const slugKey = slug ? makeKey(contentType, slug) : key;
      try {
        const [bStatus, fStatus] = await Promise.all([
          client.getBookmarkStatus(contentType, idOrSlug),
          client.getFavoriteStatus(contentType, idOrSlug),
        ]);
        setBookmarkIdsByKey((prev) => {
          const next = { ...prev };
          if (bStatus.bookmarked && bStatus.bookmarkId) {
            next[key] = bStatus.bookmarkId;
            next[slugKey] = bStatus.bookmarkId;
          } else {
            delete next[key];
            delete next[slugKey];
          }
          return next;
        });
        setFavoriteIdsByKey((prev) => {
          const next = { ...prev };
          if (fStatus.favorited && fStatus.favoriteId) {
            next[key] = fStatus.favoriteId;
            next[slugKey] = fStatus.favoriteId;
          } else {
            delete next[key];
            delete next[slugKey];
          }
          return next;
        });
      } catch {
        // Silent best-effort sync; toggle handles explicit error feedback
      }
    },
    [client, isAuthenticated]
  );

  const toggleItem = useCallback(
    async (
      kind: "bookmark" | "favorite",
      meta: EngagementTargetMeta
    ): Promise<EngagementActionOutcome> => {
      const targetId = meta.contentId || meta.slug;
      const idKey = makeKey(meta.contentType, targetId);
      const slugKey = makeKey(meta.contentType, meta.slug);
      const lockKey = `${kind}:${slugKey}`;

      if (inFlightRef.current.has(lockKey)) {
        return { ok: false, message: "Request already in progress." };
      }

      inFlightRef.current.add(lockKey);
      setPendingKeys((prev) => ({
        ...prev,
        [`${kind}:${idKey}`]: true,
        [lockKey]: true,
      }));

      const currentlySaved =
        kind === "bookmark"
          ? Boolean(bookmarkIdsByKey[idKey] || bookmarkIdsByKey[slugKey])
          : Boolean(favoriteIdsByKey[idKey] || favoriteIdsByKey[slugKey]);

      try {
        if (currentlySaved) {
          const existingId =
            kind === "bookmark"
              ? bookmarkIdsByKey[idKey] || bookmarkIdsByKey[slugKey]
              : favoriteIdsByKey[idKey] || favoriteIdsByKey[slugKey];
          const res =
            kind === "bookmark"
              ? await client.removeBookmark(
                  existingId
                    ? { id: existingId }
                    : { contentType: meta.contentType, contentId: targetId }
                )
              : await client.removeFavorite(
                  existingId
                    ? { id: existingId }
                    : { contentType: meta.contentType, contentId: targetId }
                );

          if (kind === "bookmark") {
            setBookmarks((prev) => prev.filter((item) => item.id !== res.id));
            setBookmarkIdsByKey((prev) => {
              const next = { ...prev };
              delete next[idKey];
              delete next[slugKey];
              return next;
            });
          } else {
            setFavorites((prev) => prev.filter((item) => item.id !== res.id));
            setFavoriteIdsByKey((prev) => {
              const next = { ...prev };
              delete next[idKey];
              delete next[slugKey];
              return next;
            });
          }

          return {
            ok: true,
            saved: false,
            message:
              kind === "bookmark"
                ? "Removed from bookmarks."
                : "Removed from favorites.",
          };
        }

        const created =
          kind === "bookmark"
            ? await client.addBookmark(
                { contentType: meta.contentType, contentId: targetId },
                meta
              )
            : await client.addFavorite(
                { contentType: meta.contentType, contentId: targetId },
                meta
              );

        if (kind === "bookmark") {
          setBookmarks((prev) => [
            created,
            ...prev.filter((item) => item.id !== created.id),
          ]);
          setBookmarkIdsByKey((prev) => ({
            ...prev,
            [makeKey(created.contentType, created.contentId)]: created.id,
            [makeKey(created.contentType, created.slug)]: created.id,
            [idKey]: created.id,
            [slugKey]: created.id,
          }));
        } else {
          setFavorites((prev) => [
            created,
            ...prev.filter((item) => item.id !== created.id),
          ]);
          setFavoriteIdsByKey((prev) => ({
            ...prev,
            [makeKey(created.contentType, created.contentId)]: created.id,
            [makeKey(created.contentType, created.slug)]: created.id,
            [idKey]: created.id,
            [slugKey]: created.id,
          }));
        }

        return {
          ok: true,
          saved: true,
          message:
            kind === "bookmark"
              ? "Saved to your bookmarks."
              : "Added to your favorites.",
        };
      } catch (err) {
        return {
          ok: false,
          message: toSafeEngagementErrorMessage(err, kind),
        };
      } finally {
        inFlightRef.current.delete(lockKey);
        setPendingKeys((prev) => {
          const next = { ...prev };
          delete next[`${kind}:${idKey}`];
          delete next[lockKey];
          return next;
        });
      }
    },
    [bookmarkIdsByKey, client, favoriteIdsByKey]
  );

  const removeById = useCallback(
    async (
      kind: "bookmark" | "favorite",
      id: string
    ): Promise<EngagementActionOutcome> => {
      const lockKey = `${kind}:id:${id}`;
      if (inFlightRef.current.has(lockKey)) {
        return { ok: false, message: "Removal already in progress." };
      }
      inFlightRef.current.add(lockKey);
      try {
        if (kind === "bookmark") {
          await client.removeBookmark({ id });
          setBookmarks((prev) => {
            const removed = prev.find((item) => item.id === id);
            if (removed) {
              setBookmarkIdsByKey((mapPrev) => {
                const next = { ...mapPrev };
                delete next[makeKey(removed.contentType, removed.contentId)];
                delete next[makeKey(removed.contentType, removed.slug)];
                return next;
              });
            }
            return prev.filter((item) => item.id !== id);
          });
        } else {
          await client.removeFavorite({ id });
          setFavorites((prev) => {
            const removed = prev.find((item) => item.id === id);
            if (removed) {
              setFavoriteIdsByKey((mapPrev) => {
                const next = { ...mapPrev };
                delete next[makeKey(removed.contentType, removed.contentId)];
                delete next[makeKey(removed.contentType, removed.slug)];
                return next;
              });
            }
            return prev.filter((item) => item.id !== id);
          });
        }
        return {
          ok: true,
          saved: false,
          message:
            kind === "bookmark" ? "Bookmark removed." : "Favorite removed.",
        };
      } catch (err) {
        return {
          ok: false,
          message: toSafeEngagementErrorMessage(err, kind),
        };
      } finally {
        inFlightRef.current.delete(lockKey);
      }
    },
    [client]
  );

  const value = useMemo<EngagementContextValue>(
    () => ({
      bookmarks: isAuthenticated ? bookmarks : [],
      favorites: isAuthenticated ? favorites : [],
      bookmarksPagination: isAuthenticated ? bookmarksPagination : null,
      favoritesPagination: isAuthenticated ? favoritesPagination : null,
      loadingBookmarks,
      loadingFavorites,
      bookmarksError: isAuthenticated ? bookmarksError : null,
      favoritesError: isAuthenticated ? favoritesError : null,
      isBookmarked,
      isFavorited,
      isPendingAction,
      ensureItemStatus,
      toggleBookmark: (meta) => toggleItem("bookmark", meta),
      toggleFavorite: (meta) => toggleItem("favorite", meta),
      removeBookmarkById: (id) => removeById("bookmark", id),
      removeFavoriteById: (id) => removeById("favorite", id),
      reloadBookmarks,
      reloadFavorites,
      submitReport: (input) => client.submitReport(input),
    }),
    [
      bookmarks,
      bookmarksError,
      bookmarksPagination,
      client,
      ensureItemStatus,
      favorites,
      favoritesError,
      favoritesPagination,
      isAuthenticated,
      isBookmarked,
      isFavorited,
      isPendingAction,
      loadingBookmarks,
      loadingFavorites,
      reloadBookmarks,
      reloadFavorites,
      removeById,
      toggleItem,
    ]
  );

  return (
    <EngagementContext.Provider value={value}>
      {children}
    </EngagementContext.Provider>
  );
}

export function useEngagement(): EngagementContextValue {
  const ctx = useContext(EngagementContext);
  if (!ctx) {
    throw new Error("useEngagement must be used inside an EngagementProvider.");
  }
  return ctx;
}
