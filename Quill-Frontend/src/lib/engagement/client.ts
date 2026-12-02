import { apiClient, type ApiMethodOptions } from "../api/client.ts";
import { ApiError } from "../api/errors.ts";
import { resolveConfiguredDataSource } from "../../services/providers/selector.ts";
import type {
  BookmarkStatusResult,
  EngagementContentType,
  EngagementListParams,
  EngagementPaginationMeta,
  EngagementTargetMeta,
  FavoriteStatusResult,
  PaginatedEngagementResult,
  RemoveEngagementResult,
  SavedEngagementItem,
  SubmitReportInput,
  SubmitReportResult,
} from "../../types/engagement.ts";
import {
  isValidEngagementContentType,
  validateEngagementTarget,
  validateReportInput,
} from "./validation.ts";

export interface EngagementHttpClient {
  get<T>(path: string, options?: ApiMethodOptions): Promise<T>;
  post<T>(path: string, body?: unknown, options?: ApiMethodOptions): Promise<T>;
  delete<T>(path: string, options?: ApiMethodOptions): Promise<T>;
}

export type EngagementRemoveSelector =
  | { id: string }
  | { contentType: EngagementContentType; contentId: string };

export interface QuillEngagementClient {
  listBookmarks(
    params?: EngagementListParams
  ): Promise<PaginatedEngagementResult>;
  addBookmark(
    target: { contentType: EngagementContentType; contentId: string },
    meta?: EngagementTargetMeta
  ): Promise<SavedEngagementItem>;
  removeBookmark(
    selector: EngagementRemoveSelector
  ): Promise<RemoveEngagementResult>;
  getBookmarkStatus(
    contentType: EngagementContentType,
    contentId: string
  ): Promise<BookmarkStatusResult>;
  listFavorites(
    params?: EngagementListParams
  ): Promise<PaginatedEngagementResult>;
  addFavorite(
    target: { contentType: EngagementContentType; contentId: string },
    meta?: EngagementTargetMeta
  ): Promise<SavedEngagementItem>;
  removeFavorite(
    selector: EngagementRemoveSelector
  ): Promise<RemoveEngagementResult>;
  getFavoriteStatus(
    contentType: EngagementContentType,
    contentId: string
  ): Promise<FavoriteStatusResult>;
  submitReport(input: SubmitReportInput): Promise<SubmitReportResult>;
}

export interface CreateEngagementClientOptions {
  http?: EngagementHttpClient;
  resolveDataSource?: () => "mock" | "api";
  isMockAuthenticated?: () => boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function throwInvalidResponse(url: string, message: string): never {
  throw new ApiError({
    code: "INVALID_RESPONSE",
    message,
    status: 500,
    url,
  });
}

function throwValidationError(url: string, message: string): never {
  throw new ApiError({
    code: "VALIDATION_ERROR",
    message,
    status: 400,
    url,
  });
}

function mapSavedEngagementItem(
  raw: unknown,
  url: string
): SavedEngagementItem {
  if (!isRecord(raw)) {
    throwInvalidResponse(url, "Unexpected saved item payload from backend.");
  }
  if (
    typeof raw.id !== "string" ||
    !raw.id.trim() ||
    typeof raw.contentId !== "string" ||
    !raw.contentId.trim() ||
    !isValidEngagementContentType(raw.contentType) ||
    typeof raw.slug !== "string" ||
    !raw.slug.trim() ||
    typeof raw.title !== "string" ||
    !raw.title.trim()
  ) {
    throwInvalidResponse(
      url,
      "Saved content record is missing required fields."
    );
  }

  return {
    id: raw.id.trim(),
    contentId: raw.contentId.trim(),
    contentType: raw.contentType,
    slug: raw.slug.trim(),
    title: raw.title.trim(),
    summary: typeof raw.summary === "string" ? raw.summary : "",
    category: typeof raw.category === "string" ? raw.category : null,
    region: typeof raw.region === "string" ? raw.region : null,
    readingTimeMinutes:
      typeof raw.readingTimeMinutes === "number"
        ? raw.readingTimeMinutes
        : null,
    opportunityType:
      typeof raw.opportunityType === "string" ? raw.opportunityType : null,
    providerName:
      typeof raw.providerName === "string" ? raw.providerName : null,
    deadlineType:
      typeof raw.deadlineType === "string" ? raw.deadlineType : null,
    deadlineAt: typeof raw.deadlineAt === "string" ? raw.deadlineAt : null,
    status: typeof raw.status === "string" ? raw.status : "published",
    savedAt:
      typeof raw.savedAt === "string" && raw.savedAt.trim()
        ? raw.savedAt
        : new Date().toISOString(),
  };
}

function mapPaginationMeta(
  raw: unknown,
  url: string
): EngagementPaginationMeta {
  if (
    !isRecord(raw) ||
    typeof raw.page !== "number" ||
    typeof raw.pageSize !== "number" ||
    typeof raw.total !== "number" ||
    typeof raw.totalPages !== "number"
  ) {
    throwInvalidResponse(url, "Saved content pagination metadata is invalid.");
  }
  return {
    page: raw.page,
    pageSize: raw.pageSize,
    total: raw.total,
    totalPages: raw.totalPages,
  };
}

function mapPaginatedEngagementList(
  raw: unknown,
  url: string
): PaginatedEngagementResult {
  if (!isRecord(raw) || !Array.isArray(raw.items)) {
    throwInvalidResponse(url, "Expected paginated saved content list.");
  }
  return {
    items: raw.items.map((item) => mapSavedEngagementItem(item, url)),
    pagination: mapPaginationMeta(raw.pagination, url),
  };
}

interface MockEngagementStore {
  bookmarks: SavedEngagementItem[];
  favorites: SavedEngagementItem[];
  pendingReportKeys: Set<string>;
}

export function createQuillEngagementClient(
  options: CreateEngagementClientOptions = {}
): QuillEngagementClient {
  const http: EngagementHttpClient = options.http ?? apiClient;
  const resolveDataSource =
    options.resolveDataSource ?? (() => resolveConfiguredDataSource());
  const isMockAuthenticated = options.isMockAuthenticated ?? (() => true);

  const mockStore: MockEngagementStore = {
    bookmarks: [],
    favorites: [],
    pendingReportKeys: new Set<string>(),
  };

  function assertMockSignedIn(url: string): void {
    if (!isMockAuthenticated()) {
      throw new ApiError({
        code: "UNAUTHORIZED",
        message: "Please sign in to your reader account to continue.",
        status: 401,
        url,
      });
    }
  }

  function listMockCollection(
    collection: SavedEngagementItem[],
    params: EngagementListParams = {},
    url: string
  ): PaginatedEngagementResult {
    assertMockSignedIn(url);
    const filterType = params.type ?? "all";
    const page =
      typeof params.page === "number" && params.page >= 1
        ? Math.floor(params.page)
        : 1;
    const pageSize =
      typeof params.pageSize === "number" && params.pageSize >= 1
        ? Math.min(50, Math.floor(params.pageSize))
        : 24;

    const filtered =
      filterType === "all"
        ? collection
        : collection.filter((item) => item.contentType === filterType);

    const total = filtered.length;
    const totalPages = Math.ceil(total / pageSize);
    const offset = (page - 1) * pageSize;

    return {
      items: filtered.slice(offset, offset + pageSize),
      pagination: { page, pageSize, total, totalPages },
      isMockPreview: true,
    };
  }

  function addMockItem(
    collection: SavedEngagementItem[],
    kind: "bookmark" | "favorite",
    target: { contentType: EngagementContentType; contentId: string },
    meta: EngagementTargetMeta | undefined,
    url: string
  ): SavedEngagementItem {
    assertMockSignedIn(url);
    const exists = collection.some(
      (entry) =>
        entry.contentType === target.contentType &&
        (entry.contentId === target.contentId || entry.slug === target.contentId)
    );
    if (exists) {
      throw new ApiError({
        code: "CONFLICT",
        message:
          kind === "bookmark"
            ? "This item is already in your bookmarks."
            : "This item is already marked as favorite.",
        status: 409,
        url,
      });
    }

    const item: SavedEngagementItem = {
      id: `mock_${kind}_${Date.now()}_${collection.length + 1}`,
      contentId: meta?.contentId || target.contentId,
      contentType: target.contentType,
      slug: meta?.slug || target.contentId,
      title: meta?.title || target.contentId,
      summary: meta?.summary || "",
      category: meta?.category ?? null,
      region: meta?.region ?? null,
      readingTimeMinutes: meta?.readingTimeMinutes ?? null,
      opportunityType: meta?.opportunityType ?? null,
      providerName: meta?.providerName ?? null,
      deadlineType: meta?.deadlineType ?? null,
      deadlineAt: meta?.deadlineAt ?? null,
      status: "published",
      savedAt: new Date().toISOString(),
      isMockPreview: true,
    };
    collection.unshift(item);
    return item;
  }

  function removeMockItem(
    collection: SavedEngagementItem[],
    kind: "bookmark" | "favorite",
    selector: EngagementRemoveSelector,
    url: string
  ): RemoveEngagementResult {
    assertMockSignedIn(url);
    const idx =
      "id" in selector
        ? collection.findIndex((entry) => entry.id === selector.id)
        : collection.findIndex(
            (entry) =>
              entry.contentType === selector.contentType &&
              (entry.contentId === selector.contentId ||
                entry.slug === selector.contentId)
          );

    if (idx === -1) {
      throw new ApiError({
        code: "NOT_FOUND",
        message:
          kind === "bookmark" ? "Bookmark not found." : "Favorite not found.",
        status: 404,
        url,
      });
    }

    const [removed] = collection.splice(idx, 1);
    return { removed: true, id: removed.id, isMockPreview: true };
  }

  async function listCollection(
    kind: "bookmark" | "favorite",
    params: EngagementListParams = {}
  ): Promise<PaginatedEngagementResult> {
    const endpoint = kind === "bookmark" ? "/bookmarks" : "/favorites";
    if (resolveDataSource() === "mock") {
      const store =
        kind === "bookmark" ? mockStore.bookmarks : mockStore.favorites;
      return listMockCollection(store, params, endpoint);
    }

    const page =
      typeof params.page === "number" && Number.isFinite(params.page)
        ? Math.max(1, Math.floor(params.page))
        : undefined;
    const pageSize =
      typeof params.pageSize === "number" && Number.isFinite(params.pageSize)
        ? Math.min(50, Math.max(1, Math.floor(params.pageSize)))
        : undefined;

    const raw = await http.get<unknown>(endpoint, {
      params: {
        type: params.type && params.type !== "all" ? params.type : undefined,
        page,
        pageSize,
      },
      credentials: "include",
    });

    return mapPaginatedEngagementList(raw, `/api/v1${endpoint}`);
  }

  async function addItem(
    kind: "bookmark" | "favorite",
    target: { contentType: EngagementContentType; contentId: string },
    meta?: EngagementTargetMeta
  ): Promise<SavedEngagementItem> {
    const endpoint = kind === "bookmark" ? "/bookmarks" : "/favorites";
    const check = validateEngagementTarget(target);
    if (!check.valid || !check.data) {
      throwValidationError(endpoint, check.message || "Invalid content target.");
    }

    if (resolveDataSource() === "mock") {
      const store =
        kind === "bookmark" ? mockStore.bookmarks : mockStore.favorites;
      return addMockItem(store, kind, check.data, meta, endpoint);
    }

    const raw = await http.post<unknown>(endpoint, check.data, {
      credentials: "include",
    });

    if (!isRecord(raw)) {
      throwInvalidResponse(
        `/api/v1${endpoint}`,
        "Invalid engagement creation payload."
      );
    }

    const key = kind === "bookmark" ? "bookmark" : "favorite";
    const record = raw[key];
    if (!record) {
      throwInvalidResponse(
        `/api/v1${endpoint}`,
        `Missing ${key} record in response.`
      );
    }

    return mapSavedEngagementItem(record, `/api/v1${endpoint}`);
  }

  async function removeItem(
    kind: "bookmark" | "favorite",
    selector: EngagementRemoveSelector
  ): Promise<RemoveEngagementResult> {
    const endpoint = kind === "bookmark" ? "/bookmarks" : "/favorites";
    const query: Record<string, string> = {};

    if ("id" in selector) {
      const id = selector.id.trim();
      if (!id) throwValidationError(endpoint, "Record identifier is required.");
      query.id = id;
    } else {
      const check = validateEngagementTarget(selector);
      if (!check.valid || !check.data) {
        throwValidationError(endpoint, check.message || "Invalid selector.");
      }
      query.contentType = check.data.contentType;
      query.contentId = check.data.contentId;
    }

    if (resolveDataSource() === "mock") {
      const store =
        kind === "bookmark" ? mockStore.bookmarks : mockStore.favorites;
      return removeMockItem(store, kind, selector, endpoint);
    }

    const raw = await http.delete<unknown>(endpoint, {
      params: query,
      credentials: "include",
    });

    if (!isRecord(raw) || raw.removed !== true || typeof raw.id !== "string") {
      throwInvalidResponse(
        `/api/v1${endpoint}`,
        "Invalid removal response from backend."
      );
    }

    return { removed: true, id: raw.id };
  }

  return {
    listBookmarks(params) {
      return listCollection("bookmark", params);
    },

    addBookmark(target, meta) {
      return addItem("bookmark", target, meta);
    },

    removeBookmark(selector) {
      return removeItem("bookmark", selector);
    },

    async getBookmarkStatus(contentType, contentId) {
      const check = validateEngagementTarget({ contentType, contentId });
      if (!check.valid || !check.data) {
        throwValidationError(
          "/bookmarks/status",
          check.message || "Invalid status target."
        );
      }

      if (resolveDataSource() === "mock") {
        assertMockSignedIn("/bookmarks/status");
        const found = mockStore.bookmarks.find(
          (entry) =>
            entry.contentType === check.data!.contentType &&
            (entry.contentId === check.data!.contentId ||
              entry.slug === check.data!.contentId)
        );
        return {
          bookmarked: Boolean(found),
          bookmarkId: found?.id ?? null,
          isMockPreview: true,
        };
      }

      const raw = await http.get<unknown>("/bookmarks/status", {
        params: check.data,
        credentials: "include",
      });
      if (!isRecord(raw) || typeof raw.bookmarked !== "boolean") {
        throwInvalidResponse(
          "/api/v1/bookmarks/status",
          "Invalid bookmark status payload."
        );
      }
      return {
        bookmarked: raw.bookmarked,
        bookmarkId:
          typeof raw.bookmarkId === "string" ? raw.bookmarkId : null,
      };
    },

    listFavorites(params) {
      return listCollection("favorite", params);
    },

    addFavorite(target, meta) {
      return addItem("favorite", target, meta);
    },

    removeFavorite(selector) {
      return removeItem("favorite", selector);
    },

    async getFavoriteStatus(contentType, contentId) {
      const check = validateEngagementTarget({ contentType, contentId });
      if (!check.valid || !check.data) {
        throwValidationError(
          "/favorites/status",
          check.message || "Invalid status target."
        );
      }

      if (resolveDataSource() === "mock") {
        assertMockSignedIn("/favorites/status");
        const found = mockStore.favorites.find(
          (entry) =>
            entry.contentType === check.data!.contentType &&
            (entry.contentId === check.data!.contentId ||
              entry.slug === check.data!.contentId)
        );
        return {
          favorited: Boolean(found),
          favoriteId: found?.id ?? null,
          isMockPreview: true,
        };
      }

      const raw = await http.get<unknown>("/favorites/status", {
        params: check.data,
        credentials: "include",
      });
      if (!isRecord(raw) || typeof raw.favorited !== "boolean") {
        throwInvalidResponse(
          "/api/v1/favorites/status",
          "Invalid favorite status payload."
        );
      }
      return {
        favorited: raw.favorited,
        favoriteId:
          typeof raw.favoriteId === "string" ? raw.favoriteId : null,
      };
    },

    async submitReport(input) {
      const check = validateReportInput(input);
      if (!check.valid || !check.data) {
        throwValidationError(
          "/reports",
          check.message || "Invalid report details."
        );
      }

      if (resolveDataSource() === "mock") {
        assertMockSignedIn("/reports");
        const key = `${check.data.contentType}:${check.data.contentId}`;
        if (mockStore.pendingReportKeys.has(key)) {
          throw new ApiError({
            code: "CONFLICT",
            message:
              "You have already submitted a pending report for this content item.",
            status: 409,
            url: "/reports",
          });
        }
        mockStore.pendingReportKeys.add(key);
        return {
          submitted: true,
          reportId: `mock_rpt_${Date.now()}`,
          message:
            "Preview mode: report validated locally. Connect Quill Backend API (NEXT_PUBLIC_QUILL_DATA_SOURCE=api) to submit editorial reports.",
          isMockPreview: true,
        };
      }

      const raw = await http.post<unknown>("/reports", check.data, {
        credentials: "include",
      });
      if (
        !isRecord(raw) ||
        raw.submitted !== true ||
        typeof raw.reportId !== "string" ||
        typeof raw.message !== "string"
      ) {
        throwInvalidResponse(
          "/api/v1/reports",
          "Unexpected report confirmation response."
        );
      }

      return {
        submitted: true,
        reportId: raw.reportId,
        message: raw.message,
      };
    },
  };
}

export const engagementClient = createQuillEngagementClient();
