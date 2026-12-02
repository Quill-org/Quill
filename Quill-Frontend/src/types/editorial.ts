import type { WriterContentType, WriterDraftStatus } from "./writer.ts";

export type EditorialStatusFilter =
  | "all"
  | "submitted"
  | "in_review"
  | "revision_requested"
  | "approved"
  | "published"
  | "archived";

export type EditorialTypeFilter = "all" | WriterContentType;

export interface EditorialReviewHistoryItem {
  id: string;
  contentId: string;
  roundNumber: number;
  status: string;
  writerUserId: string | null;
  writerName: string | null;
  reviewerUserId: string | null;
  reviewerName: string | null;
  approvedByUserId: string | null;
  approvedByName: string | null;
  publishedByUserId: string | null;
  publishedByName: string | null;
  writerNote: string | null;
  feedback: string | null;
  internalNotes: string | null;
  submittedAt: string;
  reviewStartedAt: string | null;
  reviewedAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EditorialSubmissionAuthor {
  id: string;
  name: string;
  slug: string;
  roleTitle: string | null;
  avatarUrl: string | null;
}

export interface EditorialSubmissionTag {
  id: string;
  name: string;
  slug: string;
}

export interface EditorialSubmission {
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
  author: EditorialSubmissionAuthor | null;
  writerUser: { id: string; name: string } | null;
  assignedReviewer: { id: string; name: string } | null;
  region: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  topics: string[];
  tagIds: string[];
  tags: EditorialSubmissionTag[];
  readingTimeMinutes: number;
  status: WriterDraftStatus;
  publishedAt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  latestReview: EditorialReviewHistoryItem | null;
  reviews: EditorialReviewHistoryItem[];
  createdAt: string;
  updatedAt: string;
  isMockPreview?: boolean;
}

export interface EditorialQueuePagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface EditorialQueueSummary {
  submittedCount: number;
  inReviewCount: number;
  revisionRequestedCount: number;
  approvedCount: number;
  publishedCount: number;
  archivedCount: number;
}

export interface PaginatedEditorialQueue {
  items: EditorialSubmission[];
  pagination: EditorialQueuePagination;
  summary: EditorialQueueSummary;
}

export interface EditorialQueueParams {
  status?: EditorialStatusFilter;
  type?: EditorialTypeFilter;
  assignedToMe?: boolean;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface EditorialRevisionRequestInput {
  feedback: string;
  internalNotes?: string | null;
}

export interface EditorialApproveInput {
  feedback?: string | null;
  internalNotes?: string | null;
}

export interface EditorialHistoryResponse {
  contentId: string;
  status: WriterDraftStatus;
  reviews: EditorialReviewHistoryItem[];
}
