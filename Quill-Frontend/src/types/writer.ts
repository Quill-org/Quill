export type WriterContentType = "article" | "news" | "guide" | "discover";

export type WriterDraftStatus =
  | "draft"
  | "submitted"
  | "in_review"
  | "revision_requested"
  | "approved"
  | "published"
  | "archived"
  | "review";

export type WriterDraftStatusFilter = "all" | WriterDraftStatus;

export type WriterContentTypeFilter = "all" | WriterContentType;

export interface WriterReviewRecord {
  id: string;
  roundNumber: number;
  status: string;
  writerNote: string | null;
  feedback: string | null;
  reviewerName: string | null;
  submittedAt: string;
  reviewStartedAt: string | null;
  reviewedAt: string | null;
  publishedAt: string | null;
}

export interface WriterProfile {
  id: string;
  name: string;
  slug: string;
  roleTitle: string | null;
  bio: string | null;
  avatarUrl: string | null;
  createdAt: string;
  isMockPreview?: boolean;
}

export interface UpdateWriterProfileInput {
  name?: string;
  slug?: string;
  roleTitle?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
}

export interface WriterDraft {
  id: string;
  slug: string;
  contentType: WriterContentType;
  title: string;
  summary: string;
  bodyMarkdown: string;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  categoryId: string | null;
  categoryName: string | null;
  authorId: string | null;
  region: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  topics: string[];
  tagIds: string[];
  readingTimeMinutes: number;
  status: WriterDraftStatus;
  isEditable: boolean;
  canDelete: boolean;
  canSubmit: boolean;
  canResubmit: boolean;
  latestReview: WriterReviewRecord | null;
  reviews: WriterReviewRecord[];
  seoTitle: string | null;
  seoDescription: string | null;
  createdAt: string;
  updatedAt: string;
  isMockPreview?: boolean;
}

export interface WriterDraftPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface WriterDraftSummary {
  totalCount: number;
  draftCount: number;
  submittedCount: number;
  inReviewCount: number;
  revisionRequestedCount: number;
  approvedCount: number;
  publishedCount: number;
}

export interface PaginatedWriterDrafts {
  items: WriterDraft[];
  pagination: WriterDraftPagination;
  summary: WriterDraftSummary;
}

export interface WriterDraftListParams {
  type?: WriterContentTypeFilter;
  status?: WriterDraftStatusFilter;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface CreateWriterDraftInput {
  title: string;
  slug?: string;
  contentType: WriterContentType;
  summary: string;
  bodyMarkdown: string;
  coverImageUrl?: string | null;
  coverImageAlt?: string | null;
  categoryId?: string | null;
  region?: string | null;
  sourceName?: string | null;
  sourceUrl?: string | null;
  topics?: string[];
  tagIds?: string[];
  seoTitle?: string | null;
  seoDescription?: string | null;
}

export type UpdateWriterDraftInput = Partial<CreateWriterDraftInput>;

export interface WriterSubmitDraftInput {
  writerNote?: string | null;
}

export interface DeleteWriterDraftResult {
  deleted: true;
  id: string;
}
