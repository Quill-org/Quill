export const ENGAGEMENT_CONTENT_TYPES = [
  "article",
  "news",
  "guide",
  "discover",
  "opportunity",
] as const;

export type EngagementContentType = (typeof ENGAGEMENT_CONTENT_TYPES)[number];

export const ENGAGEMENT_FILTER_TYPES = [
  "all",
  ...ENGAGEMENT_CONTENT_TYPES,
] as const;

export type EngagementFilterType = (typeof ENGAGEMENT_FILTER_TYPES)[number];

export const REPORT_REASONS = [
  "inaccurate_information",
  "outdated_content",
  "spam_or_misleading",
  "inappropriate_content",
  "broken_link_or_resource",
  "other",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  inaccurate_information: "Inaccurate information",
  outdated_content: "Outdated content",
  spam_or_misleading: "Spam or misleading content",
  inappropriate_content: "Inappropriate content",
  broken_link_or_resource: "Broken link or resource",
  other: "Other",
};

export interface EngagementTargetMeta {
  contentType: EngagementContentType;
  contentId: string;
  slug: string;
  title: string;
  summary?: string;
  category?: string | null;
  region?: string | null;
  readingTimeMinutes?: number | null;
  opportunityType?: string | null;
  providerName?: string | null;
  deadlineType?: string | null;
  deadlineAt?: string | null;
}

export interface SavedEngagementItem {
  id: string;
  contentId: string;
  contentType: EngagementContentType;
  slug: string;
  title: string;
  summary: string;
  category: string | null;
  region: string | null;
  readingTimeMinutes: number | null;
  opportunityType: string | null;
  providerName: string | null;
  deadlineType: string | null;
  deadlineAt: string | null;
  status: string;
  savedAt: string;
  isMockPreview?: boolean;
}

export interface EngagementPaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PaginatedEngagementResult {
  items: SavedEngagementItem[];
  pagination: EngagementPaginationMeta;
  isMockPreview?: boolean;
}

export interface EngagementListParams {
  type?: EngagementFilterType;
  page?: number;
  pageSize?: number;
}

export interface BookmarkStatusResult {
  bookmarked: boolean;
  bookmarkId: string | null;
  isMockPreview?: boolean;
}

export interface FavoriteStatusResult {
  favorited: boolean;
  favoriteId: string | null;
  isMockPreview?: boolean;
}

export interface RemoveEngagementResult {
  removed: boolean;
  id: string;
  isMockPreview?: boolean;
}

export interface SubmitReportInput {
  contentType: EngagementContentType;
  contentId: string;
  reason: ReportReason;
  explanation?: string;
}

export interface SubmitReportResult {
  submitted: boolean;
  reportId: string;
  message: string;
  isMockPreview?: boolean;
}
