import type { AuthRole } from "./auth.ts";
import type { WriterContentType, WriterDraftStatus } from "./writer.ts";

export type AdminUserRoleFilter = "all" | AuthRole;
export type AdminUserStatusFilter = "all" | "active" | "suspended";
export type AdminUserAccountStatus = "active" | "suspended";

export type AdminContentStatusFilter = "all" | WriterDraftStatus;
export type AdminContentTypeFilter = "all" | WriterContentType;

export interface AdminUserListItem {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: AuthRole;
  status: AdminUserAccountStatus;
  banned: boolean;
  banReason: string | null;
  banExpires: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminLinkedAuthor {
  id: string;
  name: string;
  slug: string;
}

export interface AdminUserDetail extends AdminUserListItem {
  activeSessionCount: number;
  authoredContentCount: number;
  linkedAuthor: AdminLinkedAuthor | null;
  providers: string[];
}

export interface AdminAuditActor {
  id: string;
  name: string;
  role: string;
}

export interface AdminAuditLogEntry {
  id: string;
  actorUserId: string | null;
  actor: AdminAuditActor | null;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AdminDashboardOverview {
  users: {
    total: number;
    verifiedCount: number;
    suspendedCount: number;
    byRole: Record<AuthRole, number>;
  };
  content: {
    total: number;
    publishedCount: number;
    draftCount: number;
    submittedCount: number;
    inReviewCount: number;
    revisionRequestedCount: number;
    approvedCount: number;
    archivedCount: number;
  };
  recentAudit: AdminAuditLogEntry[];
}

export interface AdminPaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface AdminUsersParams {
  role?: AdminUserRoleFilter;
  status?: AdminUserStatusFilter;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface PaginatedAdminUsers {
  items: AdminUserListItem[];
  pagination: AdminPaginationMeta;
}

export interface AdminRoleUpdateInput {
  role: AuthRole;
  reason?: string;
}

export interface AdminAccountStatusInput {
  action: "suspend" | "reactivate";
  reason?: string;
  expiresInDays?: number;
}

export interface AdminContentCategorySummary {
  id: string;
  name: string;
  slug: string;
}

export interface AdminContentAuthorSummary {
  id: string;
  name: string;
  slug: string;
}

export interface AdminContentItem {
  id: string;
  slug: string;
  contentType: WriterContentType;
  title: string;
  summary: string;
  bodyMarkdown?: string;
  category: AdminContentCategorySummary | null;
  author: AdminContentAuthorSummary | null;
  topics: string[];
  region: string | null;
  readingTimeMinutes: number;
  status: WriterDraftStatus;
  publishedAt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminContentParams {
  status?: AdminContentStatusFilter;
  type?: AdminContentTypeFilter;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface PaginatedAdminContent {
  items: AdminContentItem[];
  pagination: AdminPaginationMeta;
}

export interface AdminContentUpdateInput {
  title?: string;
  summary?: string;
  seoTitle?: string;
  seoDescription?: string;
  region?: string;
}

export interface AdminAuditLogParams {
  action?: string;
  actorUserId?: string;
  entityType?: string;
  from?: string;
  to?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface PaginatedAdminAuditLogs {
  items: AdminAuditLogEntry[];
  pagination: AdminPaginationMeta;
}

export interface AdminSiteSettings {
  siteName: string;
  tagline: string;
  heroHeadline: string;
  heroSubheadline: string;
  announcementText: string;
  announcementHref: string;
  contactEmail: string;
}

export interface AdminStaffSummary {
  id: string;
  name: string;
  email: string;
  role: AuthRole;
  createdAt: string;
}

export interface AdminSettingsPayload {
  settings: AdminSiteSettings;
  staffUsers: AdminStaffSummary[];
  currentRole: AuthRole;
}
