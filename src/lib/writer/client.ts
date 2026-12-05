import { apiClient, type ApiMethodOptions } from "../api/client.ts";
import { ApiError } from "../api/errors.ts";
import { authClient } from "../auth/client.ts";
import {
  convertHtmlToQuillMarkdown,
  normalizePlainOrMarkdownImport,
  type ImportedDocResult,
} from "../editor/doc-import.ts";
import { resolveConfiguredDataSource } from "../../services/providers/selector.ts";
import type { AuthRole } from "../../types/auth.ts";
import type {
  CreateWriterDraftInput,
  DeleteWriterDraftResult,
  PaginatedWriterDrafts,
  UpdateWriterDraftInput,
  UpdateWriterProfileInput,
  WriterDraft,
  WriterDraftListParams,
  WriterDraftPagination,
  WriterDraftSummary,
  WriterProfile,
  WriterReviewRecord,
  WriterSubmitDraftInput,
} from "../../types/writer.ts";
import {
  deriveDraftSlug,
  isValidWriterContentType,
  isValidWriterDraftStatus,
  isWriterEditableStatus,
  validateWriterDraftCreateInput,
  validateWriterDraftUpdateInput,
  validateWriterProfileInput,
  validateWriterSubmissionNoteInput,
} from "./validation.ts";

export interface WriterHttpClient {
  get<T>(path: string, options?: ApiMethodOptions): Promise<T>;
  post<T>(path: string, body?: unknown, options?: ApiMethodOptions): Promise<T>;
  patch<T>(
    path: string,
    body?: unknown,
    options?: ApiMethodOptions
  ): Promise<T>;
  delete<T>(path: string, options?: ApiMethodOptions): Promise<T>;
}

export interface MockWriterActor {
  authenticated: boolean;
  role: AuthRole | null;
  emailVerified?: boolean;
  userId?: string;
  name?: string;
}

export interface CreateWriterClientOptions {
  http?: WriterHttpClient;
  resolveDataSource?: () => "mock" | "api";
  getMockActor?: () => MockWriterActor | Promise<MockWriterActor>;
  initialMockDrafts?: WriterDraft[];
}

export interface UploadedWriterMediaResult {
  id: string;
  url: string;
  filename: string;
  altText: string | null;
}

export interface QuillWriterClient {
  getProfile(): Promise<WriterProfile>;
  updateProfile(input: UpdateWriterProfileInput): Promise<WriterProfile>;
  uploadMedia(file: File, altText?: string): Promise<UploadedWriterMediaResult>;
  importDocument(file: File): Promise<ImportedDocResult>;
  listDrafts(params?: WriterDraftListParams): Promise<PaginatedWriterDrafts>;
  getDraft(id: string): Promise<WriterDraft>;
  createDraft(input: CreateWriterDraftInput): Promise<WriterDraft>;
  updateDraft(id: string, input: UpdateWriterDraftInput): Promise<WriterDraft>;
  deleteDraft(id: string): Promise<DeleteWriterDraftResult>;
  submitDraft(id: string, input?: WriterSubmitDraftInput): Promise<WriterDraft>;
  resubmitDraft(
    id: string,
    input?: WriterSubmitDraftInput
  ): Promise<WriterDraft>;
}

const AUTHORIZED_WRITER_ROLES = new Set<AuthRole>([
  "writer",
  "editor",
  "admin",
]);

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

function readNullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function mapWriterProfile(raw: unknown, url: string): WriterProfile {
  if (
    !isRecord(raw) ||
    typeof raw.id !== "string" ||
    !raw.id.trim() ||
    typeof raw.name !== "string" ||
    typeof raw.slug !== "string"
  ) {
    throwInvalidResponse(url, "Unexpected writer profile payload from backend.");
  }

  return {
    id: raw.id.trim(),
    name: raw.name.trim(),
    slug: raw.slug.trim(),
    roleTitle: readNullableString(raw.roleTitle),
    bio: readNullableString(raw.bio),
    avatarUrl: readNullableString(raw.avatarUrl),
    createdAt:
      typeof raw.createdAt === "string" && raw.createdAt.trim()
        ? raw.createdAt
        : new Date().toISOString(),
  };
}

function mapWriterReviewRecord(raw: unknown): WriterReviewRecord | null {
  if (
    !isRecord(raw) ||
    typeof raw.id !== "string" ||
    typeof raw.roundNumber !== "number" ||
    typeof raw.status !== "string"
  ) {
    return null;
  }
  return {
    id: raw.id,
    roundNumber: raw.roundNumber,
    status: raw.status,
    writerNote: readNullableString(raw.writerNote),
    feedback: readNullableString(raw.feedback),
    reviewerName: readNullableString(raw.reviewerName),
    submittedAt:
      typeof raw.submittedAt === "string" && raw.submittedAt.trim()
        ? raw.submittedAt
        : new Date().toISOString(),
    reviewStartedAt: readNullableString(raw.reviewStartedAt),
    reviewedAt: readNullableString(raw.reviewedAt),
    publishedAt: readNullableString(raw.publishedAt),
  };
}

function mapWriterDraft(raw: unknown, url: string): WriterDraft {
  if (
    !isRecord(raw) ||
    typeof raw.id !== "string" ||
    !raw.id.trim() ||
    typeof raw.slug !== "string" ||
    !raw.slug.trim() ||
    !isValidWriterContentType(raw.contentType) ||
    typeof raw.title !== "string" ||
    !isValidWriterDraftStatus(raw.status)
  ) {
    throwInvalidResponse(url, "Unexpected writer draft payload from backend.");
  }

  const reviews = Array.isArray(raw.reviews)
    ? raw.reviews
        .map((item) => mapWriterReviewRecord(item))
        .filter((item): item is WriterReviewRecord => item !== null)
    : [];
  const latestReview =
    (raw.latestReview ? mapWriterReviewRecord(raw.latestReview) : null) ??
    reviews[0] ??
    null;

  return {
    id: raw.id.trim(),
    slug: raw.slug.trim(),
    contentType: raw.contentType,
    title: raw.title,
    summary: typeof raw.summary === "string" ? raw.summary : "",
    bodyMarkdown: typeof raw.bodyMarkdown === "string" ? raw.bodyMarkdown : "",
    coverImageUrl: readNullableString(raw.coverImageUrl),
    coverImageAlt: readNullableString(raw.coverImageAlt),
    categoryId: readNullableString(raw.categoryId),
    categoryName: readNullableString(raw.categoryName),
    authorId: readNullableString(raw.authorId),
    region: readNullableString(raw.region),
    sourceName: readNullableString(raw.sourceName),
    sourceUrl: readNullableString(raw.sourceUrl),
    topics: readStringArray(raw.topics),
    tagIds: readStringArray(raw.tagIds),
    readingTimeMinutes:
      typeof raw.readingTimeMinutes === "number" &&
      Number.isFinite(raw.readingTimeMinutes)
        ? raw.readingTimeMinutes
        : 1,
    status: raw.status,
    isEditable:
      typeof raw.isEditable === "boolean"
        ? raw.isEditable
        : isWriterEditableStatus(raw.status),
    canDelete:
      typeof raw.canDelete === "boolean"
        ? raw.canDelete
        : raw.status === "draft",
    canSubmit:
      typeof raw.canSubmit === "boolean"
        ? raw.canSubmit
        : raw.status === "draft",
    canResubmit:
      typeof raw.canResubmit === "boolean"
        ? raw.canResubmit
        : raw.status === "revision_requested",
    latestReview,
    reviews,
    seoTitle: readNullableString(raw.seoTitle),
    seoDescription: readNullableString(raw.seoDescription),
    createdAt:
      typeof raw.createdAt === "string" && raw.createdAt.trim()
        ? raw.createdAt
        : new Date().toISOString(),
    updatedAt:
      typeof raw.updatedAt === "string" && raw.updatedAt.trim()
        ? raw.updatedAt
        : new Date().toISOString(),
  };
}

function mapPaginationMeta(raw: unknown, url: string): WriterDraftPagination {
  if (
    !isRecord(raw) ||
    typeof raw.page !== "number" ||
    typeof raw.pageSize !== "number" ||
    typeof raw.total !== "number" ||
    typeof raw.totalPages !== "number"
  ) {
    throwInvalidResponse(url, "Writer draft pagination metadata is invalid.");
  }
  return {
    page: raw.page,
    pageSize: raw.pageSize,
    total: raw.total,
    totalPages: raw.totalPages,
  };
}

function mapDraftSummary(raw: unknown, totalFallback: number): WriterDraftSummary {
  if (!isRecord(raw)) {
    return {
      totalCount: totalFallback,
      draftCount: totalFallback,
      submittedCount: 0,
      inReviewCount: 0,
      revisionRequestedCount: 0,
      approvedCount: 0,
      publishedCount: 0,
    };
  }
  return {
    totalCount:
      typeof raw.totalCount === "number" ? raw.totalCount : totalFallback,
    draftCount:
      typeof raw.draftCount === "number" ? raw.draftCount : totalFallback,
    submittedCount:
      typeof raw.submittedCount === "number" ? raw.submittedCount : 0,
    inReviewCount:
      typeof raw.inReviewCount === "number" ? raw.inReviewCount : 0,
    revisionRequestedCount:
      typeof raw.revisionRequestedCount === "number"
        ? raw.revisionRequestedCount
        : 0,
    approvedCount:
      typeof raw.approvedCount === "number" ? raw.approvedCount : 0,
    publishedCount:
      typeof raw.publishedCount === "number" ? raw.publishedCount : 0,
  };
}

function estimateMockReadingMinutes(markdown: string): number {
  const words = markdown.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 220));
}

export function createQuillWriterClient(
  options: CreateWriterClientOptions = {}
): QuillWriterClient {
  const http: WriterHttpClient = options.http ?? apiClient;
  const resolveDataSource =
    options.resolveDataSource ?? (() => resolveConfiguredDataSource());
  const getMockActor =
    options.getMockActor ??
    (async (): Promise<MockWriterActor> => {
      const session = await authClient.getSession();
      if (!session.authenticated || !session.user) {
        return { authenticated: false, role: null };
      }
      return {
        authenticated: true,
        role: session.user.role,
        emailVerified: session.user.emailVerified,
        userId: session.user.id,
        name: session.user.name,
      };
    });

  let mockProfile: WriterProfile = {
    id: "mock-author-1",
    name: "Quill Contributor",
    slug: "quill-contributor",
    roleTitle: "Contributing Writer",
    bio: "Reporting across higher education, technology, and global fellowships.",
    avatarUrl: null,
    createdAt: "2026-01-15T10:00:00.000Z",
    isMockPreview: true,
  };

  let mockDraftCounter = 1;
  const mockDrafts: WriterDraft[] = options.initialMockDrafts
    ? options.initialMockDrafts.map((item) => ({ ...item }))
    : [];

  async function requireMockWriterActor(url: string): Promise<MockWriterActor> {
    const actor = await getMockActor();
    if (!actor.authenticated) {
      throw new ApiError({
        code: "UNAUTHORIZED",
        message: "Authentication required.",
        status: 401,
        url,
      });
    }
    if (actor.emailVerified === false) {
      throw new ApiError({
        code: "EMAIL_NOT_VERIFIED",
        message: "Verify your email address to access the writer workspace.",
        status: 403,
        url,
      });
    }
    if (!actor.role || !AUTHORIZED_WRITER_ROLES.has(actor.role)) {
      throw new ApiError({
        code: "FORBIDDEN",
        message: "Insufficient permissions for writer workspace.",
        status: 403,
        url,
      });
    }
    return actor;
  }

  return {
    async getProfile() {
      if (resolveDataSource() === "mock") {
        const actor = await requireMockWriterActor("/api/v1/writer/profile");
        if (actor.name && mockProfile.name === "Quill Contributor") {
          mockProfile = {
            ...mockProfile,
            name: actor.name,
            slug: deriveDraftSlug(actor.name) || mockProfile.slug,
          };
        }
        return { ...mockProfile, isMockPreview: true };
      }

      const raw = await http.get<unknown>("/writer/profile", {
        credentials: "include",
      });
      if (!isRecord(raw) || raw.profile === undefined) {
        throwInvalidResponse(
          "/api/v1/writer/profile",
          "Writer profile response is missing profile details."
        );
      }
      return mapWriterProfile(raw.profile, "/api/v1/writer/profile");
    },

    async updateProfile(input) {
      const check = validateWriterProfileInput(input);
      if (!check.valid || !check.data) {
        throwValidationError(
          "/api/v1/writer/profile",
          check.message || "Invalid writer profile fields."
        );
      }

      if (resolveDataSource() === "mock") {
        await requireMockWriterActor("/api/v1/writer/profile");
        mockProfile = {
          ...mockProfile,
          ...check.data,
          isMockPreview: true,
        };
        return { ...mockProfile };
      }

      const raw = await http.patch<unknown>("/writer/profile", check.data, {
        credentials: "include",
      });
      if (!isRecord(raw) || raw.profile === undefined) {
        throwInvalidResponse(
          "/api/v1/writer/profile",
          "Writer profile update response is invalid."
        );
      }
      return mapWriterProfile(raw.profile, "/api/v1/writer/profile");
    },

    async listDrafts(params = {}) {
      if (resolveDataSource() === "mock") {
        await requireMockWriterActor("/api/v1/writer/drafts");
        const filterType = params.type ?? "all";
        const filterStatus = params.status ?? "all";
        const query = params.q?.trim().toLowerCase() || "";
        const page =
          typeof params.page === "number" && params.page >= 1
            ? Math.floor(params.page)
            : 1;
        const pageSize =
          typeof params.pageSize === "number" && params.pageSize >= 1
            ? Math.min(50, Math.floor(params.pageSize))
            : 24;

        const filtered = mockDrafts.filter((draft) => {
          if (filterType !== "all" && draft.contentType !== filterType) {
            return false;
          }
          if (filterStatus !== "all" && draft.status !== filterStatus) {
            return false;
          }
          if (
            query &&
            !draft.title.toLowerCase().includes(query) &&
            !draft.summary.toLowerCase().includes(query) &&
            !draft.slug.toLowerCase().includes(query)
          ) {
            return false;
          }
          return true;
        });

        const total = filtered.length;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const offset = (page - 1) * pageSize;

        return {
          items: filtered.slice(offset, offset + pageSize).map((item) => ({
            ...item,
            isMockPreview: true,
          })),
          pagination: {
            page,
            pageSize,
            total,
            totalPages,
          },
          summary: {
            totalCount: mockDrafts.length,
            draftCount: mockDrafts.filter((item) => item.status === "draft")
              .length,
            submittedCount: mockDrafts.filter(
              (item) => item.status === "submitted"
            ).length,
            inReviewCount: mockDrafts.filter(
              (item) => item.status === "in_review"
            ).length,
            revisionRequestedCount: mockDrafts.filter(
              (item) => item.status === "revision_requested"
            ).length,
            approvedCount: mockDrafts.filter(
              (item) => item.status === "approved"
            ).length,
            publishedCount: mockDrafts.filter(
              (item) => item.status === "published"
            ).length,
          },
        };
      }

      const raw = await http.get<unknown>("/writer/drafts", {
        params: {
          type: params.type,
          status: params.status,
          q: params.q?.trim() || undefined,
          page: params.page,
          pageSize: params.pageSize,
        },
        credentials: "include",
      });

      if (!isRecord(raw) || !Array.isArray(raw.items)) {
        throwInvalidResponse(
          "/api/v1/writer/drafts",
          "Expected paginated writer draft list."
        );
      }

      const items = raw.items.map((item) =>
        mapWriterDraft(item, "/api/v1/writer/drafts")
      );
      const pagination = mapPaginationMeta(
        raw.pagination,
        "/api/v1/writer/drafts"
      );

      return {
        items,
        pagination,
        summary: mapDraftSummary(raw.summary, pagination.total),
      };
    },

    async getDraft(id) {
      const cleanId = id.trim();
      if (!cleanId) {
        throwValidationError("/api/v1/writer/drafts", "Draft ID is required.");
      }

      if (resolveDataSource() === "mock") {
        await requireMockWriterActor(`/api/v1/writer/drafts/${cleanId}`);
        const found = mockDrafts.find((item) => item.id === cleanId);
        if (!found) {
          throw new ApiError({
            code: "NOT_FOUND",
            message: "Draft not found.",
            status: 404,
            url: `/api/v1/writer/drafts/${cleanId}`,
          });
        }
        return { ...found, isMockPreview: true };
      }

      const url = `/writer/drafts/${encodeURIComponent(cleanId)}`;
      const raw = await http.get<unknown>(url, {
        credentials: "include",
      });
      if (!isRecord(raw) || raw.draft === undefined) {
        throwInvalidResponse(
          `/api/v1${url}`,
          "Writer draft detail response is invalid."
        );
      }
      return mapWriterDraft(raw.draft, `/api/v1${url}`);
    },

    async createDraft(input) {
      const check = validateWriterDraftCreateInput(input);
      if (!check.valid || !check.data) {
        throwValidationError(
          "/api/v1/writer/drafts",
          check.message || "Invalid draft input."
        );
      }

      if (resolveDataSource() === "mock") {
        await requireMockWriterActor("/api/v1/writer/drafts");
        const slug =
          check.data.slug ??
          deriveDraftSlug(check.data.title) ??
          `draft-${mockDraftCounter}`;
        if (mockDrafts.some((item) => item.slug === slug)) {
          throw new ApiError({
            code: "CONFLICT",
            message: "An article or draft with this slug already exists.",
            status: 409,
            url: "/api/v1/writer/drafts",
          });
        }
        const now = new Date().toISOString();
        const created: WriterDraft = {
          id: `mock-draft-${mockDraftCounter++}`,
          slug,
          contentType: check.data.contentType,
          title: check.data.title,
          summary: check.data.summary,
          bodyMarkdown: check.data.bodyMarkdown,
          coverImageUrl: check.data.coverImageUrl ?? null,
          coverImageAlt: check.data.coverImageAlt ?? null,
          categoryId: check.data.categoryId ?? null,
          categoryName: null,
          authorId: mockProfile.id,
          region: check.data.region ?? null,
          sourceName: check.data.sourceName ?? null,
          sourceUrl: check.data.sourceUrl ?? null,
          topics: check.data.topics ?? [],
          tagIds: check.data.tagIds ?? [],
          readingTimeMinutes: estimateMockReadingMinutes(check.data.bodyMarkdown),
          status: "draft",
          isEditable: true,
          canDelete: true,
          canSubmit: true,
          canResubmit: false,
          latestReview: null,
          reviews: [],
          seoTitle: check.data.seoTitle ?? null,
          seoDescription: check.data.seoDescription ?? null,
          createdAt: now,
          updatedAt: now,
          isMockPreview: true,
        };
        mockDrafts.unshift(created);
        return { ...created };
      }

      const raw = await http.post<unknown>("/writer/drafts", check.data, {
        credentials: "include",
      });
      if (!isRecord(raw) || raw.draft === undefined) {
        throwInvalidResponse(
          "/api/v1/writer/drafts",
          "Writer draft creation response is invalid."
        );
      }
      return mapWriterDraft(raw.draft, "/api/v1/writer/drafts");
    },

    async updateDraft(id, input) {
      const cleanId = id.trim();
      if (!cleanId) {
        throwValidationError("/api/v1/writer/drafts", "Draft ID is required.");
      }

      const check = validateWriterDraftUpdateInput(input);
      if (!check.valid || !check.data) {
        throwValidationError(
          `/api/v1/writer/drafts/${cleanId}`,
          check.message || "Invalid draft update details."
        );
      }

      if (resolveDataSource() === "mock") {
        await requireMockWriterActor(`/api/v1/writer/drafts/${cleanId}`);
        const index = mockDrafts.findIndex((item) => item.id === cleanId);
        if (index === -1) {
          throw new ApiError({
            code: "NOT_FOUND",
            message: "Draft not found.",
            status: 404,
            url: `/api/v1/writer/drafts/${cleanId}`,
          });
        }
        const existing = mockDrafts[index];
        if (!isWriterEditableStatus(existing.status)) {
          throw new ApiError({
            code: "CONFLICT",
            message:
              "Only entries in draft or revision-requested status can be edited in the writer workspace.",
            status: 409,
            url: `/api/v1/writer/drafts/${cleanId}`,
          });
        }
        if (
          check.data.slug &&
          mockDrafts.some(
            (item) => item.id !== cleanId && item.slug === check.data?.slug
          )
        ) {
          throw new ApiError({
            code: "CONFLICT",
            message: "Another entry already uses this slug.",
            status: 409,
            url: `/api/v1/writer/drafts/${cleanId}`,
          });
        }

        const nextBody = check.data.bodyMarkdown ?? existing.bodyMarkdown;
        const updated: WriterDraft = {
          ...existing,
          ...check.data,
          readingTimeMinutes: estimateMockReadingMinutes(nextBody),
          status: existing.status,
          isEditable: isWriterEditableStatus(existing.status),
          canDelete: existing.status === "draft",
          canSubmit: existing.status === "draft",
          canResubmit: existing.status === "revision_requested",
          updatedAt: new Date().toISOString(),
          isMockPreview: true,
        };
        mockDrafts[index] = updated;
        return { ...updated };
      }

      const url = `/writer/drafts/${encodeURIComponent(cleanId)}`;
      const raw = await http.patch<unknown>(url, check.data, {
        credentials: "include",
      });
      if (!isRecord(raw) || raw.draft === undefined) {
        throwInvalidResponse(
          `/api/v1${url}`,
          "Writer draft update response is invalid."
        );
      }
      return mapWriterDraft(raw.draft, `/api/v1${url}`);
    },

    async deleteDraft(id) {
      const cleanId = id.trim();
      if (!cleanId) {
        throwValidationError("/api/v1/writer/drafts", "Draft ID is required.");
      }

      if (resolveDataSource() === "mock") {
        await requireMockWriterActor(`/api/v1/writer/drafts/${cleanId}`);
        const index = mockDrafts.findIndex((item) => item.id === cleanId);
        if (index === -1) {
          throw new ApiError({
            code: "NOT_FOUND",
            message: "Draft not found.",
            status: 404,
            url: `/api/v1/writer/drafts/${cleanId}`,
          });
        }
        if (mockDrafts[index].status !== "draft") {
          throw new ApiError({
            code: "CONFLICT",
            message: "Only draft entries can be deleted from the writer workspace.",
            status: 409,
            url: `/api/v1/writer/drafts/${cleanId}`,
          });
        }
        mockDrafts.splice(index, 1);
        return { deleted: true, id: cleanId };
      }

      const url = `/writer/drafts/${encodeURIComponent(cleanId)}`;
      const raw = await http.delete<unknown>(url, {
        credentials: "include",
      });
      if (
        !isRecord(raw) ||
        raw.deleted !== true ||
        typeof raw.id !== "string"
      ) {
        throwInvalidResponse(
          `/api/v1${url}`,
          "Writer draft deletion confirmation is invalid."
        );
      }
      return {
        deleted: true,
        id: raw.id,
      };
    },

    async submitDraft(id, input = {}) {
      const cleanId = id.trim();
      if (!cleanId) {
        throwValidationError("/api/v1/writer/drafts", "Draft ID is required.");
      }

      const check = validateWriterSubmissionNoteInput(input);
      if (!check.valid || !check.data) {
        throwValidationError(
          `/api/v1/writer/drafts/${cleanId}/submit`,
          check.message || "Invalid submission note."
        );
      }

      if (resolveDataSource() === "mock") {
        const actor = await requireMockWriterActor(
          `/api/v1/writer/drafts/${cleanId}/submit`
        );
        const index = mockDrafts.findIndex((item) => item.id === cleanId);
        if (index === -1) {
          throw new ApiError({
            code: "NOT_FOUND",
            message: "Draft not found.",
            status: 404,
            url: `/api/v1/writer/drafts/${cleanId}/submit`,
          });
        }
        const existing = mockDrafts[index];
        if (existing.status !== "draft") {
          throw new ApiError({
            code: "CONFLICT",
            message: `Cannot submit content from '${existing.status}' status.`,
            status: 409,
            url: `/api/v1/writer/drafts/${cleanId}/submit`,
          });
        }

        const now = new Date().toISOString();
        const nextRound =
          existing.reviews.length > 0
            ? Math.max(...existing.reviews.map((r) => r.roundNumber)) + 1
            : 1;
        const newReview: WriterReviewRecord = {
          id: `mock-rev-${cleanId}-${nextRound}`,
          roundNumber: nextRound,
          status: "submitted",
          writerNote: check.data.writerNote ?? null,
          feedback: null,
          reviewerName: null,
          submittedAt: now,
          reviewStartedAt: null,
          reviewedAt: null,
          publishedAt: null,
        };
        const updated: WriterDraft = {
          ...existing,
          authorId: existing.authorId ?? actor.userId ?? mockProfile.id,
          status: "submitted",
          isEditable: false,
          canDelete: false,
          canSubmit: false,
          canResubmit: false,
          latestReview: newReview,
          reviews: [newReview, ...existing.reviews],
          updatedAt: now,
          isMockPreview: true,
        };
        mockDrafts[index] = updated;
        return { ...updated };
      }

      const url = `/writer/drafts/${encodeURIComponent(cleanId)}/submit`;
      const raw = await http.post<unknown>(url, check.data, {
        credentials: "include",
      });
      if (!isRecord(raw) || raw.draft === undefined) {
        throwInvalidResponse(
          `/api/v1${url}`,
          "Draft submission response is invalid."
        );
      }
      return mapWriterDraft(raw.draft, `/api/v1${url}`);
    },

    async resubmitDraft(id, input = {}) {
      const cleanId = id.trim();
      if (!cleanId) {
        throwValidationError("/api/v1/writer/drafts", "Draft ID is required.");
      }

      const check = validateWriterSubmissionNoteInput(input);
      if (!check.valid || !check.data) {
        throwValidationError(
          `/api/v1/writer/drafts/${cleanId}/resubmit`,
          check.message || "Invalid resubmission note."
        );
      }

      if (resolveDataSource() === "mock") {
        await requireMockWriterActor(
          `/api/v1/writer/drafts/${cleanId}/resubmit`
        );
        const index = mockDrafts.findIndex((item) => item.id === cleanId);
        if (index === -1) {
          throw new ApiError({
            code: "NOT_FOUND",
            message: "Draft not found.",
            status: 404,
            url: `/api/v1/writer/drafts/${cleanId}/resubmit`,
          });
        }
        const existing = mockDrafts[index];
        if (existing.status !== "revision_requested") {
          throw new ApiError({
            code: "CONFLICT",
            message: `Only content in 'revision_requested' status can be resubmitted.`,
            status: 409,
            url: `/api/v1/writer/drafts/${cleanId}/resubmit`,
          });
        }

        const now = new Date().toISOString();
        const nextRound =
          existing.reviews.length > 0
            ? Math.max(...existing.reviews.map((r) => r.roundNumber)) + 1
            : 1;
        const newReview: WriterReviewRecord = {
          id: `mock-rev-${cleanId}-${nextRound}`,
          roundNumber: nextRound,
          status: "submitted",
          writerNote: check.data.writerNote ?? null,
          feedback: null,
          reviewerName: null,
          submittedAt: now,
          reviewStartedAt: null,
          reviewedAt: null,
          publishedAt: null,
        };
        const updated: WriterDraft = {
          ...existing,
          status: "submitted",
          isEditable: false,
          canDelete: false,
          canSubmit: false,
          canResubmit: false,
          latestReview: newReview,
          reviews: [newReview, ...existing.reviews],
          updatedAt: now,
          isMockPreview: true,
        };
        mockDrafts[index] = updated;
        return { ...updated };
      }

      const url = `/writer/drafts/${encodeURIComponent(cleanId)}/resubmit`;
      const raw = await http.post<unknown>(url, check.data, {
        credentials: "include",
      });
      if (!isRecord(raw) || raw.draft === undefined) {
        throwInvalidResponse(
          `/api/v1${url}`,
          "Draft resubmission response is invalid."
        );
      }
      return mapWriterDraft(raw.draft, `/api/v1${url}`);
    },

    async uploadMedia(file, altText) {
      if (!(file instanceof File)) {
        throw new ApiError({
          code: "VALIDATION_ERROR",
          message: "Please choose an image file to upload.",
          status: 400,
          url: "/api/v1/writer/media",
        });
      }

      if (resolveDataSource() === "mock") {
        await requireMockWriterActor("/api/v1/writer/media");
        const objectUrl =
          typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
            ? URL.createObjectURL(file)
            : `https://example.com/mock-media-${Date.now()}.png`;
        return {
          id: `mock_med_${Date.now()}`,
          url: objectUrl,
          filename: file.name,
          altText: altText?.trim() || null,
        };
      }

      const formData = new FormData();
      formData.append("file", file);
      if (altText?.trim()) {
        formData.append("altText", altText.trim());
      }

      const raw = await http.post<unknown>("/writer/media", formData, {
        credentials: "include",
      });
      if (!isRecord(raw) || typeof raw.url !== "string" || !raw.url.trim()) {
        throwInvalidResponse(
          "/api/v1/writer/media",
          "Media upload response did not include an image URL."
        );
      }
      return {
        id: typeof raw.id === "string" ? raw.id : `med_${Date.now()}`,
        url: raw.url,
        filename: typeof raw.filename === "string" ? raw.filename : file.name,
        altText: typeof raw.altText === "string" ? raw.altText : null,
      };
    },

    async importDocument(file) {
      if (!(file instanceof File)) {
        throw new ApiError({
          code: "VALIDATION_ERROR",
          message: "Please choose a document file to import.",
          status: 400,
          url: "/api/v1/writer/import-doc",
        });
      }

      if (resolveDataSource() === "mock") {
        await requireMockWriterActor("/api/v1/writer/import-doc");
        const lower = file.name.toLowerCase();
        if (lower.endsWith(".html") || lower.endsWith(".htm")) {
          return convertHtmlToQuillMarkdown(await file.text());
        }
        if (lower.endsWith(".md") || lower.endsWith(".markdown") || lower.endsWith(".txt")) {
          return normalizePlainOrMarkdownImport(await file.text());
        }
        throw new ApiError({
          code: "VALIDATION_ERROR",
          message: "Word .docx conversion requires the live API backend.",
          status: 400,
          url: "/api/v1/writer/import-doc",
        });
      }

      const formData = new FormData();
      formData.append("file", file);

      const raw = await http.post<unknown>("/writer/import-doc", formData, {
        credentials: "include",
      });
      if (!isRecord(raw) || typeof raw.markdown !== "string") {
        throwInvalidResponse(
          "/api/v1/writer/import-doc",
          "Document import response did not include sanitized content."
        );
      }

      const statsRaw = isRecord(raw.stats) ? raw.stats : {};
      return {
        markdown: raw.markdown,
        suggestedTitle:
          typeof raw.suggestedTitle === "string" ? raw.suggestedTitle : null,
        warnings: Array.isArray(raw.warnings)
          ? raw.warnings.filter((item): item is string => typeof item === "string")
          : [],
        stats: {
          strippedFontStyles: Boolean(statsRaw.strippedFontStyles),
          headingsConverted:
            typeof statsRaw.headingsConverted === "number"
              ? statsRaw.headingsConverted
              : 0,
          listsConverted:
            typeof statsRaw.listsConverted === "number"
              ? statsRaw.listsConverted
              : 0,
          tablesConverted:
            typeof statsRaw.tablesConverted === "number"
              ? statsRaw.tablesConverted
              : 0,
          linksPreserved:
            typeof statsRaw.linksPreserved === "number"
              ? statsRaw.linksPreserved
              : 0,
          unsafeLinksStripped:
            typeof statsRaw.unsafeLinksStripped === "number"
              ? statsRaw.unsafeLinksStripped
              : 0,
          imagesPreserved:
            typeof statsRaw.imagesPreserved === "number"
              ? statsRaw.imagesPreserved
              : 0,
          skippedEmbeddedImages:
            typeof statsRaw.skippedEmbeddedImages === "number"
              ? statsRaw.skippedEmbeddedImages
              : 0,
        },
      };
    },
  };
}

export const writerClient = createQuillWriterClient();
