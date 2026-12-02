import { apiClient, type ApiMethodOptions } from "../api/client.ts";
import { ApiError } from "../api/errors.ts";
import { authClient } from "../auth/client.ts";
import { resolveConfiguredDataSource } from "../../services/providers/selector.ts";
import type { AuthRole } from "../../types/auth.ts";
import type {
  EditorialApproveInput,
  EditorialHistoryResponse,
  EditorialQueuePagination,
  EditorialQueueParams,
  EditorialQueueSummary,
  EditorialReviewHistoryItem,
  EditorialRevisionRequestInput,
  EditorialSubmission,
  PaginatedEditorialQueue,
} from "../../types/editorial.ts";
import {
  isValidWriterContentType,
  isValidWriterDraftStatus,
} from "../writer/validation.ts";
import {
  isAuthorizedEditorialRole,
  validateApproveInput,
  validateRevisionFeedbackInput,
} from "./validation.ts";

export interface EditorialHttpClient {
  get<T>(path: string, options?: ApiMethodOptions): Promise<T>;
  post<T>(path: string, body?: unknown, options?: ApiMethodOptions): Promise<T>;
}

export interface MockEditorialActor {
  authenticated: boolean;
  role: AuthRole | null;
  emailVerified?: boolean;
  userId?: string;
  name?: string;
}

export interface CreateEditorialClientOptions {
  http?: EditorialHttpClient;
  resolveDataSource?: () => "mock" | "api";
  getMockActor?: () => MockEditorialActor | Promise<MockEditorialActor>;
  initialMockSubmissions?: EditorialSubmission[];
}

export interface QuillEditorialClient {
  listQueue(params?: EditorialQueueParams): Promise<PaginatedEditorialQueue>;
  getSubmission(id: string): Promise<EditorialSubmission>;
  getHistory(id: string): Promise<EditorialHistoryResponse>;
  beginReview(id: string): Promise<EditorialSubmission>;
  releaseReview(id: string): Promise<EditorialSubmission>;
  requestRevisions(
    id: string,
    input: EditorialRevisionRequestInput
  ): Promise<EditorialSubmission>;
  approveSubmission(
    id: string,
    input?: EditorialApproveInput
  ): Promise<EditorialSubmission>;
  publishSubmission(id: string): Promise<EditorialSubmission>;
  archiveSubmission(id: string): Promise<EditorialSubmission>;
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

function readNullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function mapReviewHistoryItem(raw: unknown): EditorialReviewHistoryItem | null {
  if (
    !isRecord(raw) ||
    typeof raw.id !== "string" ||
    typeof raw.contentId !== "string" ||
    typeof raw.roundNumber !== "number" ||
    typeof raw.status !== "string"
  ) {
    return null;
  }

  return {
    id: raw.id,
    contentId: raw.contentId,
    roundNumber: raw.roundNumber,
    status: raw.status,
    writerUserId: readNullableString(raw.writerUserId),
    writerName: readNullableString(raw.writerName),
    reviewerUserId: readNullableString(raw.reviewerUserId),
    reviewerName: readNullableString(raw.reviewerName),
    approvedByUserId: readNullableString(raw.approvedByUserId),
    approvedByName: readNullableString(raw.approvedByName),
    publishedByUserId: readNullableString(raw.publishedByUserId),
    publishedByName: readNullableString(raw.publishedByName),
    writerNote: readNullableString(raw.writerNote),
    feedback: readNullableString(raw.feedback),
    internalNotes: readNullableString(raw.internalNotes),
    submittedAt:
      typeof raw.submittedAt === "string" && raw.submittedAt.trim()
        ? raw.submittedAt
        : new Date().toISOString(),
    reviewStartedAt: readNullableString(raw.reviewStartedAt),
    reviewedAt: readNullableString(raw.reviewedAt),
    publishedAt: readNullableString(raw.publishedAt),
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

function mapSubmission(raw: unknown, url: string): EditorialSubmission {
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
    throwInvalidResponse(
      url,
      "Unexpected editorial submission payload from backend."
    );
  }

  const authorRaw = isRecord(raw.author) ? raw.author : null;
  const writerRaw = isRecord(raw.writerUser) ? raw.writerUser : null;
  const reviewerRaw = isRecord(raw.assignedReviewer)
    ? raw.assignedReviewer
    : null;

  const reviews = Array.isArray(raw.reviews)
    ? raw.reviews
        .map((item) => mapReviewHistoryItem(item))
        .filter((item): item is EditorialReviewHistoryItem => item !== null)
    : [];

  const latestReview =
    (raw.latestReview ? mapReviewHistoryItem(raw.latestReview) : null) ??
    reviews[0] ??
    null;

  const tags = Array.isArray(raw.tags)
    ? raw.tags
        .filter(
          (item): item is { id: string; name: string; slug: string } =>
            isRecord(item) &&
            typeof item.id === "string" &&
            typeof item.name === "string" &&
            typeof item.slug === "string"
        )
        .map((item) => ({ id: item.id, name: item.name, slug: item.slug }))
    : [];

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
    author:
      authorRaw &&
      typeof authorRaw.id === "string" &&
      typeof authorRaw.name === "string" &&
      typeof authorRaw.slug === "string"
        ? {
            id: authorRaw.id,
            name: authorRaw.name,
            slug: authorRaw.slug,
            roleTitle: readNullableString(authorRaw.roleTitle),
            avatarUrl: readNullableString(authorRaw.avatarUrl),
          }
        : null,
    writerUser:
      writerRaw &&
      typeof writerRaw.id === "string" &&
      typeof writerRaw.name === "string"
        ? { id: writerRaw.id, name: writerRaw.name }
        : null,
    assignedReviewer:
      reviewerRaw &&
      typeof reviewerRaw.id === "string" &&
      typeof reviewerRaw.name === "string"
        ? { id: reviewerRaw.id, name: reviewerRaw.name }
        : null,
    region: readNullableString(raw.region),
    sourceName: readNullableString(raw.sourceName),
    sourceUrl: readNullableString(raw.sourceUrl),
    topics: readStringArray(raw.topics),
    tagIds: readStringArray(raw.tagIds),
    tags,
    readingTimeMinutes:
      typeof raw.readingTimeMinutes === "number" &&
      Number.isFinite(raw.readingTimeMinutes)
        ? raw.readingTimeMinutes
        : 1,
    status: raw.status,
    publishedAt: readNullableString(raw.publishedAt),
    seoTitle: readNullableString(raw.seoTitle),
    seoDescription: readNullableString(raw.seoDescription),
    latestReview,
    reviews,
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

function mapPaginationMeta(
  raw: unknown,
  url: string
): EditorialQueuePagination {
  if (
    !isRecord(raw) ||
    typeof raw.page !== "number" ||
    typeof raw.pageSize !== "number" ||
    typeof raw.total !== "number" ||
    typeof raw.totalPages !== "number"
  ) {
    throwInvalidResponse(url, "Editorial queue pagination metadata is invalid.");
  }
  return {
    page: raw.page,
    pageSize: raw.pageSize,
    total: raw.total,
    totalPages: raw.totalPages,
  };
}

function mapSummary(raw: unknown): EditorialQueueSummary {
  if (!isRecord(raw)) {
    return {
      submittedCount: 0,
      inReviewCount: 0,
      revisionRequestedCount: 0,
      approvedCount: 0,
      publishedCount: 0,
      archivedCount: 0,
    };
  }
  return {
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
    archivedCount:
      typeof raw.archivedCount === "number" ? raw.archivedCount : 0,
  };
}

function createDefaultMockSubmissions(): EditorialSubmission[] {
  const now = "2026-12-01T10:30:00.000Z";
  return [
    {
      id: "mock-sub-1",
      slug: "west-african-biotech-fellowships-guide",
      contentType: "guide",
      title: "Applying to Regional Biotech Research Fellowships in 2027",
      summary:
        "A practical breakdown of eligibility criteria, lab host outreach, and funding timelines across West Africa.",
      bodyMarkdown:
        "## Why Host Alignment Matters\n\nStrong fellowship applications pair candidate methodology with active laboratory priorities.\n\n- Confirm principal investigator availability before submission.\n- Cite two concrete research milestones from your prior work.",
      coverImageUrl: null,
      coverImageAlt: null,
      categoryId: "cat-guides",
      categoryName: "Guides",
      author: {
        id: "aut-writer-1",
        name: "Adaora Nwosu",
        slug: "adaora-nwosu",
        roleTitle: "Science & Education Writer",
        avatarUrl: null,
      },
      writerUser: { id: "usr-writer-1", name: "Adaora Nwosu" },
      assignedReviewer: null,
      region: "Nigeria",
      sourceName: null,
      sourceUrl: null,
      topics: ["Fellowships", "Biotech"],
      tagIds: [],
      tags: [],
      readingTimeMinutes: 3,
      status: "submitted",
      publishedAt: null,
      seoTitle: null,
      seoDescription: null,
      latestReview: {
        id: "edr-mock-1",
        contentId: "mock-sub-1",
        roundNumber: 1,
        status: "submitted",
        writerUserId: "usr-writer-1",
        writerName: "Adaora Nwosu",
        reviewerUserId: null,
        reviewerName: null,
        approvedByUserId: null,
        approvedByName: null,
        publishedByUserId: null,
        publishedByName: null,
        writerNote: "Verified current 2027 host institutes and stipend details.",
        feedback: null,
        internalNotes: null,
        submittedAt: now,
        reviewStartedAt: null,
        reviewedAt: null,
        publishedAt: null,
        createdAt: now,
        updatedAt: now,
      },
      reviews: [
        {
          id: "edr-mock-1",
          contentId: "mock-sub-1",
          roundNumber: 1,
          status: "submitted",
          writerUserId: "usr-writer-1",
          writerName: "Adaora Nwosu",
          reviewerUserId: null,
          reviewerName: null,
          approvedByUserId: null,
          approvedByName: null,
          publishedByUserId: null,
          publishedByName: null,
          writerNote:
            "Verified current 2027 host institutes and stipend details.",
          feedback: null,
          internalNotes: null,
          submittedAt: now,
          reviewStartedAt: null,
          reviewedAt: null,
          publishedAt: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
      isMockPreview: true,
    },
    {
      id: "mock-sub-2",
      slug: "public-universities-open-science-benchmarks",
      contentType: "article",
      title: "Open Science Benchmarks Across Public Research Universities",
      summary:
        "Examining data-sharing mandates, preprint adoption, and institutional repository funding across flagship campuses.",
      bodyMarkdown:
        "## Institutional Repository Trends\n\nOpen-access mandates are shifting how funded dissertations and datasets are archived.",
      coverImageUrl: null,
      coverImageAlt: null,
      categoryId: "cat-analysis",
      categoryName: "Analysis",
      author: {
        id: "aut-writer-2",
        name: "Tunde Adeyemi",
        slug: "tunde-adeyemi",
        roleTitle: "Higher Education Reporter",
        avatarUrl: null,
      },
      writerUser: { id: "usr-writer-2", name: "Tunde Adeyemi" },
      assignedReviewer: null,
      region: "International",
      sourceName: null,
      sourceUrl: null,
      topics: ["Open Science", "Higher Education"],
      tagIds: [],
      tags: [],
      readingTimeMinutes: 4,
      status: "approved",
      publishedAt: null,
      seoTitle: null,
      seoDescription: null,
      latestReview: {
        id: "edr-mock-2",
        contentId: "mock-sub-2",
        roundNumber: 1,
        status: "approved",
        writerUserId: "usr-writer-2",
        writerName: "Tunde Adeyemi",
        reviewerUserId: "usr-editor-1",
        reviewerName: "Managing Editor",
        approvedByUserId: "usr-editor-1",
        approvedByName: "Managing Editor",
        publishedByUserId: null,
        publishedByName: null,
        writerNote: null,
        feedback: "Verified citations and ready for publication slot.",
        internalNotes: null,
        submittedAt: "2026-11-30T09:00:00.000Z",
        reviewStartedAt: "2026-11-30T11:00:00.000Z",
        reviewedAt: "2026-11-30T14:00:00.000Z",
        publishedAt: null,
        createdAt: "2026-11-30T09:00:00.000Z",
        updatedAt: "2026-11-30T14:00:00.000Z",
      },
      reviews: [
        {
          id: "edr-mock-2",
          contentId: "mock-sub-2",
          roundNumber: 1,
          status: "approved",
          writerUserId: "usr-writer-2",
          writerName: "Tunde Adeyemi",
          reviewerUserId: "usr-editor-1",
          reviewerName: "Managing Editor",
          approvedByUserId: "usr-editor-1",
          approvedByName: "Managing Editor",
          publishedByUserId: null,
          publishedByName: null,
          writerNote: null,
          feedback: "Verified citations and ready for publication slot.",
          internalNotes: null,
          submittedAt: "2026-11-30T09:00:00.000Z",
          reviewStartedAt: "2026-11-30T11:00:00.000Z",
          reviewedAt: "2026-11-30T14:00:00.000Z",
          publishedAt: null,
          createdAt: "2026-11-30T09:00:00.000Z",
          updatedAt: "2026-11-30T14:00:00.000Z",
        },
      ],
      createdAt: "2026-11-30T09:00:00.000Z",
      updatedAt: "2026-11-30T14:00:00.000Z",
      isMockPreview: true,
    },
  ];
}

export function createQuillEditorialClient(
  options: CreateEditorialClientOptions = {}
): QuillEditorialClient {
  const http: EditorialHttpClient = options.http ?? apiClient;
  const resolveDataSource =
    options.resolveDataSource ?? (() => resolveConfiguredDataSource());
  const getMockActor =
    options.getMockActor ??
    (async (): Promise<MockEditorialActor> => {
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

  const mockSubmissions: EditorialSubmission[] = options.initialMockSubmissions
    ? options.initialMockSubmissions.map((item) => ({ ...item }))
    : createDefaultMockSubmissions();

  async function requireMockEditorActor(
    url: string
  ): Promise<MockEditorialActor> {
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
        message: "Verify your email address before reviewing content.",
        status: 403,
        url,
      });
    }
    if (!isAuthorizedEditorialRole(actor.role)) {
      throw new ApiError({
        code: "FORBIDDEN",
        message: "Insufficient permissions for editorial workspace.",
        status: 403,
        url,
      });
    }
    return actor;
  }

  function findMockSubmissionOrThrow(
    id: string,
    url: string
  ): { index: number; item: EditorialSubmission } {
    const index = mockSubmissions.findIndex(
      (item) => item.id === id && item.status !== "draft"
    );
    if (index === -1) {
      throw new ApiError({
        code: "NOT_FOUND",
        message: "Editorial submission not found.",
        status: 404,
        url,
      });
    }
    return { index, item: mockSubmissions[index] };
  }

  return {
    async listQueue(params = {}) {
      if (resolveDataSource() === "mock") {
        const actor = await requireMockEditorActor("/api/v1/editorial/queue");
        const visible = mockSubmissions.filter((item) => item.status !== "draft");
        const filterStatus = params.status ?? "all";
        const filterType = params.type ?? "all";
        const query = params.q?.trim().toLowerCase() || "";
        const page =
          typeof params.page === "number" && params.page >= 1
            ? Math.floor(params.page)
            : 1;
        const pageSize =
          typeof params.pageSize === "number" && params.pageSize >= 1
            ? Math.min(50, Math.floor(params.pageSize))
            : 20;

        const filtered = visible.filter((item) => {
          if (filterStatus !== "all" && item.status !== filterStatus) {
            return false;
          }
          if (filterType !== "all" && item.contentType !== filterType) {
            return false;
          }
          if (
            params.assignedToMe &&
            (item.status !== "in_review" ||
              item.assignedReviewer?.id !== actor.userId)
          ) {
            return false;
          }
          if (
            query &&
            !item.title.toLowerCase().includes(query) &&
            !item.summary.toLowerCase().includes(query) &&
            !item.slug.toLowerCase().includes(query)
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
          pagination: { page, pageSize, total, totalPages },
          summary: {
            submittedCount: visible.filter((i) => i.status === "submitted")
              .length,
            inReviewCount: visible.filter((i) => i.status === "in_review")
              .length,
            revisionRequestedCount: visible.filter(
              (i) => i.status === "revision_requested"
            ).length,
            approvedCount: visible.filter((i) => i.status === "approved").length,
            publishedCount: visible.filter((i) => i.status === "published")
              .length,
            archivedCount: visible.filter((i) => i.status === "archived").length,
          },
        };
      }

      const raw = await http.get<unknown>("/editorial/queue", {
        params: {
          status: params.status,
          type: params.type,
          assignedToMe: params.assignedToMe ? "true" : undefined,
          q: params.q?.trim() || undefined,
          page: params.page,
          pageSize: params.pageSize,
        },
        credentials: "include",
      });

      if (!isRecord(raw) || !Array.isArray(raw.items)) {
        throwInvalidResponse(
          "/api/v1/editorial/queue",
          "Expected paginated editorial queue list."
        );
      }

      return {
        items: raw.items.map((item) =>
          mapSubmission(item, "/api/v1/editorial/queue")
        ),
        pagination: mapPaginationMeta(
          raw.pagination,
          "/api/v1/editorial/queue"
        ),
        summary: mapSummary(raw.summary),
      };
    },

    async getSubmission(id) {
      const cleanId = id.trim();
      if (!cleanId) {
        throwValidationError(
          "/api/v1/editorial/submissions",
          "Submission ID is required."
        );
      }

      if (resolveDataSource() === "mock") {
        await requireMockEditorActor(`/api/v1/editorial/submissions/${cleanId}`);
        const { item } = findMockSubmissionOrThrow(
          cleanId,
          `/api/v1/editorial/submissions/${cleanId}`
        );
        return { ...item, isMockPreview: true };
      }

      const url = `/editorial/submissions/${encodeURIComponent(cleanId)}`;
      const raw = await http.get<unknown>(url, {
        credentials: "include",
      });
      if (!isRecord(raw) || raw.submission === undefined) {
        throwInvalidResponse(
          `/api/v1${url}`,
          "Editorial submission response is invalid."
        );
      }
      return mapSubmission(raw.submission, `/api/v1${url}`);
    },

    async getHistory(id) {
      const cleanId = id.trim();
      if (!cleanId) {
        throwValidationError(
          "/api/v1/editorial/submissions",
          "Submission ID is required."
        );
      }

      if (resolveDataSource() === "mock") {
        await requireMockEditorActor(
          `/api/v1/editorial/submissions/${cleanId}/history`
        );
        const { item } = findMockSubmissionOrThrow(
          cleanId,
          `/api/v1/editorial/submissions/${cleanId}/history`
        );
        return {
          contentId: item.id,
          status: item.status,
          reviews: item.reviews,
        };
      }

      const url = `/editorial/submissions/${encodeURIComponent(cleanId)}/history`;
      const raw = await http.get<unknown>(url, {
        credentials: "include",
      });
      if (
        !isRecord(raw) ||
        typeof raw.contentId !== "string" ||
        !isValidWriterDraftStatus(raw.status) ||
        !Array.isArray(raw.reviews)
      ) {
        throwInvalidResponse(
          `/api/v1${url}`,
          "Editorial review history response is invalid."
        );
      }
      return {
        contentId: raw.contentId,
        status: raw.status,
        reviews: raw.reviews
          .map((entry) => mapReviewHistoryItem(entry))
          .filter(
            (entry): entry is EditorialReviewHistoryItem => entry !== null
          ),
      };
    },

    async beginReview(id) {
      const cleanId = id.trim();
      if (!cleanId) {
        throwValidationError(
          "/api/v1/editorial/submissions",
          "Submission ID is required."
        );
      }

      if (resolveDataSource() === "mock") {
        const actor = await requireMockEditorActor(
          `/api/v1/editorial/submissions/${cleanId}/begin-review`
        );
        const { index, item } = findMockSubmissionOrThrow(
          cleanId,
          `/api/v1/editorial/submissions/${cleanId}/begin-review`
        );
        if (item.writerUser?.id && item.writerUser.id === actor.userId) {
          throw new ApiError({
            code: "FORBIDDEN",
            message: "You cannot review your own submission.",
            status: 403,
            url: `/api/v1/editorial/submissions/${cleanId}/begin-review`,
          });
        }
        if (item.status !== "submitted" && item.status !== "in_review") {
          throw new ApiError({
            code: "CONFLICT",
            message: `Cannot begin review from '${item.status}' status.`,
            status: 409,
            url: `/api/v1/editorial/submissions/${cleanId}/begin-review`,
          });
        }
        if (
          item.status === "in_review" &&
          item.assignedReviewer &&
          item.assignedReviewer.id !== actor.userId
        ) {
          throw new ApiError({
            code: "CONFLICT",
            message: "This submission is already claimed by another editor.",
            status: 409,
            url: `/api/v1/editorial/submissions/${cleanId}/begin-review`,
          });
        }

        const now = new Date().toISOString();
        const reviewerId = actor.userId ?? "mock-editor-1";
        const reviewerName = actor.name ?? "Managing Editor";
        const updatedReviews = item.reviews.map((rev, idx) =>
          idx === 0
            ? {
                ...rev,
                status: "in_review",
                reviewerUserId: reviewerId,
                reviewerName,
                reviewStartedAt: rev.reviewStartedAt ?? now,
                updatedAt: now,
              }
            : rev
        );
        const updated: EditorialSubmission = {
          ...item,
          status: "in_review",
          assignedReviewer: { id: reviewerId, name: reviewerName },
          latestReview: updatedReviews[0] ?? null,
          reviews: updatedReviews,
          updatedAt: now,
          isMockPreview: true,
        };
        mockSubmissions[index] = updated;
        return { ...updated };
      }

      const url = `/editorial/submissions/${encodeURIComponent(cleanId)}/begin-review`;
      const raw = await http.post<unknown>(url, {}, { credentials: "include" });
      if (!isRecord(raw) || raw.submission === undefined) {
        throwInvalidResponse(
          `/api/v1${url}`,
          "Begin review response is invalid."
        );
      }
      return mapSubmission(raw.submission, `/api/v1${url}`);
    },

    async releaseReview(id) {
      const cleanId = id.trim();
      if (!cleanId) {
        throwValidationError(
          "/api/v1/editorial/submissions",
          "Submission ID is required."
        );
      }

      if (resolveDataSource() === "mock") {
        const actor = await requireMockEditorActor(
          `/api/v1/editorial/submissions/${cleanId}/release`
        );
        const { index, item } = findMockSubmissionOrThrow(
          cleanId,
          `/api/v1/editorial/submissions/${cleanId}/release`
        );
        if (item.status !== "in_review") {
          throw new ApiError({
            code: "CONFLICT",
            message: "Only submissions in review can be released.",
            status: 409,
            url: `/api/v1/editorial/submissions/${cleanId}/release`,
          });
        }
        if (
          item.assignedReviewer &&
          item.assignedReviewer.id !== actor.userId &&
          actor.role !== "admin"
        ) {
          throw new ApiError({
            code: "FORBIDDEN",
            message: "Only the assigned reviewer can release this submission.",
            status: 403,
            url: `/api/v1/editorial/submissions/${cleanId}/release`,
          });
        }
        const now = new Date().toISOString();
        const updatedReviews = item.reviews.map((rev, idx) =>
          idx === 0
            ? {
                ...rev,
                status: "submitted",
                reviewerUserId: null,
                reviewerName: null,
                updatedAt: now,
              }
            : rev
        );
        const updated: EditorialSubmission = {
          ...item,
          status: "submitted",
          assignedReviewer: null,
          latestReview: updatedReviews[0] ?? null,
          reviews: updatedReviews,
          updatedAt: now,
          isMockPreview: true,
        };
        mockSubmissions[index] = updated;
        return { ...updated };
      }

      const url = `/editorial/submissions/${encodeURIComponent(cleanId)}/release`;
      const raw = await http.post<unknown>(url, {}, { credentials: "include" });
      if (!isRecord(raw) || raw.submission === undefined) {
        throwInvalidResponse(
          `/api/v1${url}`,
          "Release review response is invalid."
        );
      }
      return mapSubmission(raw.submission, `/api/v1${url}`);
    },

    async requestRevisions(id, input) {
      const cleanId = id.trim();
      if (!cleanId) {
        throwValidationError(
          "/api/v1/editorial/submissions",
          "Submission ID is required."
        );
      }
      const check = validateRevisionFeedbackInput(input);
      if (!check.valid || !check.data) {
        throwValidationError(
          `/api/v1/editorial/submissions/${cleanId}/request-revisions`,
          check.message || "Provide editorial feedback."
        );
      }

      if (resolveDataSource() === "mock") {
        const actor = await requireMockEditorActor(
          `/api/v1/editorial/submissions/${cleanId}/request-revisions`
        );
        const { index, item } = findMockSubmissionOrThrow(
          cleanId,
          `/api/v1/editorial/submissions/${cleanId}/request-revisions`
        );
        if (item.writerUser?.id && item.writerUser.id === actor.userId) {
          throw new ApiError({
            code: "FORBIDDEN",
            message: "You cannot request revisions on your own submission.",
            status: 403,
            url: `/api/v1/editorial/submissions/${cleanId}/request-revisions`,
          });
        }
        if (item.status !== "in_review") {
          throw new ApiError({
            code: "CONFLICT",
            message: "Begin reviewing this submission before requesting revisions.",
            status: 409,
            url: `/api/v1/editorial/submissions/${cleanId}/request-revisions`,
          });
        }
        const now = new Date().toISOString();
        const reviewerId = actor.userId ?? "mock-editor-1";
        const reviewerName = actor.name ?? "Managing Editor";
        const updatedReviews = item.reviews.map((rev, idx) =>
          idx === 0
            ? {
                ...rev,
                status: "revision_requested",
                reviewerUserId: reviewerId,
                reviewerName,
                feedback: check.data?.feedback ?? null,
                internalNotes: check.data?.internalNotes ?? null,
                reviewedAt: now,
                updatedAt: now,
              }
            : rev
        );
        const updated: EditorialSubmission = {
          ...item,
          status: "revision_requested",
          assignedReviewer: null,
          latestReview: updatedReviews[0] ?? null,
          reviews: updatedReviews,
          updatedAt: now,
          isMockPreview: true,
        };
        mockSubmissions[index] = updated;
        return { ...updated };
      }

      const url = `/editorial/submissions/${encodeURIComponent(cleanId)}/request-revisions`;
      const raw = await http.post<unknown>(url, check.data, {
        credentials: "include",
      });
      if (!isRecord(raw) || raw.submission === undefined) {
        throwInvalidResponse(
          `/api/v1${url}`,
          "Revision request response is invalid."
        );
      }
      return mapSubmission(raw.submission, `/api/v1${url}`);
    },

    async approveSubmission(id, input = {}) {
      const cleanId = id.trim();
      if (!cleanId) {
        throwValidationError(
          "/api/v1/editorial/submissions",
          "Submission ID is required."
        );
      }
      const check = validateApproveInput(input);
      if (!check.valid || !check.data) {
        throwValidationError(
          `/api/v1/editorial/submissions/${cleanId}/approve`,
          check.message || "Invalid approval details."
        );
      }

      if (resolveDataSource() === "mock") {
        const actor = await requireMockEditorActor(
          `/api/v1/editorial/submissions/${cleanId}/approve`
        );
        const { index, item } = findMockSubmissionOrThrow(
          cleanId,
          `/api/v1/editorial/submissions/${cleanId}/approve`
        );
        if (item.writerUser?.id && item.writerUser.id === actor.userId) {
          throw new ApiError({
            code: "FORBIDDEN",
            message: "You cannot approve your own submission.",
            status: 403,
            url: `/api/v1/editorial/submissions/${cleanId}/approve`,
          });
        }
        if (item.status !== "in_review") {
          throw new ApiError({
            code: "CONFLICT",
            message: "Begin reviewing this submission before approving it.",
            status: 409,
            url: `/api/v1/editorial/submissions/${cleanId}/approve`,
          });
        }
        const now = new Date().toISOString();
        const actorId = actor.userId ?? "mock-editor-1";
        const actorName = actor.name ?? "Managing Editor";
        const updatedReviews = item.reviews.map((rev, idx) =>
          idx === 0
            ? {
                ...rev,
                status: "approved",
                approvedByUserId: actorId,
                approvedByName: actorName,
                feedback: check.data?.feedback ?? rev.feedback,
                internalNotes: check.data?.internalNotes ?? rev.internalNotes,
                reviewedAt: now,
                updatedAt: now,
              }
            : rev
        );
        const updated: EditorialSubmission = {
          ...item,
          status: "approved",
          assignedReviewer: null,
          latestReview: updatedReviews[0] ?? null,
          reviews: updatedReviews,
          updatedAt: now,
          isMockPreview: true,
        };
        mockSubmissions[index] = updated;
        return { ...updated };
      }

      const url = `/editorial/submissions/${encodeURIComponent(cleanId)}/approve`;
      const raw = await http.post<unknown>(url, check.data, {
        credentials: "include",
      });
      if (!isRecord(raw) || raw.submission === undefined) {
        throwInvalidResponse(
          `/api/v1${url}`,
          "Submission approval response is invalid."
        );
      }
      return mapSubmission(raw.submission, `/api/v1${url}`);
    },

    async publishSubmission(id) {
      const cleanId = id.trim();
      if (!cleanId) {
        throwValidationError(
          "/api/v1/editorial/submissions",
          "Submission ID is required."
        );
      }

      if (resolveDataSource() === "mock") {
        const actor = await requireMockEditorActor(
          `/api/v1/editorial/submissions/${cleanId}/publish`
        );
        const { index, item } = findMockSubmissionOrThrow(
          cleanId,
          `/api/v1/editorial/submissions/${cleanId}/publish`
        );
        if (item.status !== "approved") {
          throw new ApiError({
            code: "CONFLICT",
            message: `Only approved submissions can be published (current status: '${item.status}').`,
            status: 409,
            url: `/api/v1/editorial/submissions/${cleanId}/publish`,
          });
        }
        const now = new Date().toISOString();
        const actorId = actor.userId ?? "mock-editor-1";
        const actorName = actor.name ?? "Managing Editor";
        const updatedReviews = item.reviews.map((rev, idx) =>
          idx === 0
            ? {
                ...rev,
                status: "published",
                publishedByUserId: actorId,
                publishedByName: actorName,
                publishedAt: item.publishedAt ?? now,
                updatedAt: now,
              }
            : rev
        );
        const updated: EditorialSubmission = {
          ...item,
          status: "published",
          publishedAt: item.publishedAt ?? now,
          latestReview: updatedReviews[0] ?? null,
          reviews: updatedReviews,
          updatedAt: now,
          isMockPreview: true,
        };
        mockSubmissions[index] = updated;
        return { ...updated };
      }

      const url = `/editorial/submissions/${encodeURIComponent(cleanId)}/publish`;
      const raw = await http.post<unknown>(url, {}, { credentials: "include" });
      if (!isRecord(raw) || raw.submission === undefined) {
        throwInvalidResponse(
          `/api/v1${url}`,
          "Publication response is invalid."
        );
      }
      return mapSubmission(raw.submission, `/api/v1${url}`);
    },

    async archiveSubmission(id) {
      const cleanId = id.trim();
      if (!cleanId) {
        throwValidationError(
          "/api/v1/editorial/submissions",
          "Submission ID is required."
        );
      }

      if (resolveDataSource() === "mock") {
        await requireMockEditorActor(
          `/api/v1/editorial/submissions/${cleanId}/archive`
        );
        const { index, item } = findMockSubmissionOrThrow(
          cleanId,
          `/api/v1/editorial/submissions/${cleanId}/archive`
        );
        if (item.status !== "published") {
          throw new ApiError({
            code: "CONFLICT",
            message: "Only published content can be archived.",
            status: 409,
            url: `/api/v1/editorial/submissions/${cleanId}/archive`,
          });
        }
        const now = new Date().toISOString();
        const updatedReviews = item.reviews.map((rev, idx) =>
          idx === 0 ? { ...rev, status: "archived", updatedAt: now } : rev
        );
        const updated: EditorialSubmission = {
          ...item,
          status: "archived",
          latestReview: updatedReviews[0] ?? null,
          reviews: updatedReviews,
          updatedAt: now,
          isMockPreview: true,
        };
        mockSubmissions[index] = updated;
        return { ...updated };
      }

      const url = `/editorial/submissions/${encodeURIComponent(cleanId)}/archive`;
      const raw = await http.post<unknown>(url, {}, { credentials: "include" });
      if (!isRecord(raw) || raw.submission === undefined) {
        throwInvalidResponse(
          `/api/v1${url}`,
          "Archive response is invalid."
        );
      }
      return mapSubmission(raw.submission, `/api/v1${url}`);
    },
  };
}

export const editorialClient = createQuillEditorialClient();
