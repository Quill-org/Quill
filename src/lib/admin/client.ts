import { apiClient, type ApiMethodOptions } from "../api/client.ts";
import { ApiError } from "../api/errors.ts";
import { authClient } from "../auth/client.ts";
import { resolveConfiguredDataSource } from "../../services/providers/selector.ts";
import type { AuthRole } from "../../types/auth.ts";
import type { WriterContentType, WriterDraftStatus } from "../../types/writer.ts";
import type {
  AdminAccountStatusInput,
  AdminAuditLogEntry,
  AdminAuditLogParams,
  AdminContentItem,
  AdminContentParams,
  AdminContentUpdateInput,
  AdminDashboardOverview,
  AdminPaginationMeta,
  AdminRoleUpdateInput,
  AdminSettingsPayload,
  AdminSiteSettings,
  AdminStaffSummary,
  AdminUserDetail,
  AdminUserListItem,
  AdminUsersParams,
  PaginatedAdminAuditLogs,
  PaginatedAdminContent,
  PaginatedAdminUsers,
} from "../../types/admin.ts";
import {
  isValidWriterContentType,
  isValidWriterDraftStatus,
} from "../writer/validation.ts";
import {
  isAuthorizedAdminRole,
  isValidAdminRole,
  validateAccountStatusInput,
  validateAdminContentEditInput,
  validateAdminSettingsInput,
  validateRoleAssignmentInput,
} from "./validation.ts";

export interface AdminHttpClient {
  get<T>(path: string, options?: ApiMethodOptions): Promise<T>;
  patch<T>(path: string, body?: unknown, options?: ApiMethodOptions): Promise<T>;
}

export interface MockAdminActor {
  authenticated: boolean;
  role: AuthRole | null;
  emailVerified?: boolean;
  userId?: string;
  name?: string;
}

export interface CreateAdminClientOptions {
  http?: AdminHttpClient;
  resolveDataSource?: () => "mock" | "api";
  getMockActor?: () => MockAdminActor | Promise<MockAdminActor>;
  initialMockUsers?: AdminUserDetail[];
  initialMockContent?: AdminContentItem[];
  initialMockAuditLogs?: AdminAuditLogEntry[];
  initialMockSettings?: AdminSiteSettings;
}

export interface QuillAdminClient {
  getDashboard(): Promise<AdminDashboardOverview>;
  listUsers(params?: AdminUsersParams): Promise<PaginatedAdminUsers>;
  getUserDetail(id: string): Promise<AdminUserDetail>;
  updateUserRole(
    id: string,
    input: AdminRoleUpdateInput
  ): Promise<AdminUserDetail>;
  updateUserStatus(
    id: string,
    input: AdminAccountStatusInput
  ): Promise<AdminUserDetail>;
  listContent(params?: AdminContentParams): Promise<PaginatedAdminContent>;
  updateContent(
    id: string,
    input: AdminContentUpdateInput
  ): Promise<{ id: string; slug: string }>;
  listAuditLogs(params?: AdminAuditLogParams): Promise<PaginatedAdminAuditLogs>;
  getSettings(): Promise<AdminSettingsPayload>;
  updateSettings(input: AdminSiteSettings): Promise<AdminSiteSettings>;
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

function readInt(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : fallback;
}

function mapPaginationMeta(raw: unknown, url: string): AdminPaginationMeta {
  if (!isRecord(raw)) {
    throwInvalidResponse(url, "Missing pagination metadata.");
  }
  const page = Math.max(1, Number(raw.page ?? 1));
  const pageSize = Math.max(1, Number(raw.pageSize ?? 20));
  const total = Math.max(0, Number(raw.total ?? 0));
  const totalPages = Math.max(
    1,
    Number(raw.totalPages ?? Math.max(1, Math.ceil(total / pageSize)))
  );

  return {
    page,
    pageSize,
    total,
    totalPages,
    hasNextPage: Boolean(raw.hasNextPage ?? page < totalPages),
    hasPreviousPage: Boolean(raw.hasPreviousPage ?? page > 1),
  };
}

function mapAdminUserItem(raw: unknown, url: string): AdminUserListItem {
  if (!isRecord(raw) || typeof raw.id !== "string") {
    throwInvalidResponse(url, "Invalid admin user record.");
  }

  const role = isValidAdminRole(raw.role) ? raw.role : "reader";
  const status =
    raw.status === "suspended" || raw.banned === true ? "suspended" : "active";

  return {
    id: raw.id,
    name: typeof raw.name === "string" ? raw.name : "Unnamed user",
    email: typeof raw.email === "string" ? raw.email : "",
    emailVerified: Boolean(raw.emailVerified),
    image: readNullableString(raw.image),
    role,
    status,
    banned: status === "suspended",
    banReason: readNullableString(raw.banReason),
    banExpires: readNullableString(raw.banExpires),
    createdAt:
      typeof raw.createdAt === "string"
        ? raw.createdAt
        : new Date().toISOString(),
    updatedAt:
      typeof raw.updatedAt === "string"
        ? raw.updatedAt
        : new Date().toISOString(),
  };
}

function mapAdminUserDetail(raw: unknown, url: string): AdminUserDetail {
  const base = mapAdminUserItem(raw, url);
  const record = raw as Record<string, unknown>;
  const linkedAuthorRaw = isRecord(record.linkedAuthor)
    ? record.linkedAuthor
    : null;

  return {
    ...base,
    activeSessionCount: readInt(record.activeSessionCount, 0),
    authoredContentCount: readInt(record.authoredContentCount, 0),
    linkedAuthor:
      linkedAuthorRaw && typeof linkedAuthorRaw.id === "string"
        ? {
            id: linkedAuthorRaw.id,
            name: String(linkedAuthorRaw.name ?? "Author"),
            slug: String(linkedAuthorRaw.slug ?? ""),
          }
        : null,
    providers: Array.isArray(record.providers)
      ? record.providers.filter((p): p is string => typeof p === "string")
      : [],
  };
}

function mapAuditEntry(raw: unknown, url: string): AdminAuditLogEntry {
  if (!isRecord(raw) || typeof raw.id !== "string") {
    throwInvalidResponse(url, "Invalid audit log entry.");
  }
  const actorRaw = isRecord(raw.actor) ? raw.actor : null;

  return {
    id: raw.id,
    actorUserId: readNullableString(raw.actorUserId),
    actor:
      actorRaw && typeof actorRaw.id === "string"
        ? {
            id: actorRaw.id,
            name: String(actorRaw.name ?? "Unknown"),
            role: String(actorRaw.role ?? "unknown"),
          }
        : null,
    action: typeof raw.action === "string" ? raw.action : "unknown",
    entityType: typeof raw.entityType === "string" ? raw.entityType : "unknown",
    entityId: typeof raw.entityId === "string" ? raw.entityId : "",
    details: isRecord(raw.details) ? raw.details : {},
    createdAt:
      typeof raw.createdAt === "string"
        ? raw.createdAt
        : new Date().toISOString(),
  };
}

function mapAdminContentItem(raw: unknown, url: string): AdminContentItem {
  if (!isRecord(raw) || typeof raw.id !== "string") {
    throwInvalidResponse(url, "Invalid admin content record.");
  }

  const contentType: WriterContentType = isValidWriterContentType(raw.contentType)
    ? raw.contentType
    : "article";
  const status: WriterDraftStatus = isValidWriterDraftStatus(raw.status)
    ? raw.status
    : "draft";
  const catRaw = isRecord(raw.category) ? raw.category : null;
  const authRaw = isRecord(raw.author) ? raw.author : null;

  return {
    id: raw.id,
    slug: typeof raw.slug === "string" ? raw.slug : "",
    contentType,
    title: typeof raw.title === "string" ? raw.title : "Untitled",
    summary: typeof raw.summary === "string" ? raw.summary : "",
    bodyMarkdown:
      typeof raw.bodyMarkdown === "string" ? raw.bodyMarkdown : undefined,
    category:
      catRaw && typeof catRaw.id === "string"
        ? {
            id: catRaw.id,
            name: String(catRaw.name ?? "Uncategorized"),
            slug: String(catRaw.slug ?? ""),
          }
        : null,
    author:
      authRaw && typeof authRaw.id === "string"
        ? {
            id: authRaw.id,
            name: String(authRaw.name ?? "Unknown"),
            slug: String(authRaw.slug ?? ""),
          }
        : null,
    topics: Array.isArray(raw.topics)
      ? raw.topics.filter((t): t is string => typeof t === "string")
      : [],
    region: readNullableString(raw.region),
    readingTimeMinutes: readInt(raw.readingTimeMinutes, 1),
    status,
    publishedAt: readNullableString(raw.publishedAt),
    seoTitle: readNullableString(raw.seoTitle),
    seoDescription: readNullableString(raw.seoDescription),
    createdAt:
      typeof raw.createdAt === "string"
        ? raw.createdAt
        : new Date().toISOString(),
    updatedAt:
      typeof raw.updatedAt === "string"
        ? raw.updatedAt
        : new Date().toISOString(),
  };
}

function mapSettingsObject(raw: unknown, url: string): AdminSiteSettings {
  if (!isRecord(raw)) {
    throwInvalidResponse(url, "Invalid site settings payload.");
  }
  return {
    siteName: typeof raw.siteName === "string" ? raw.siteName : "Quill",
    tagline: typeof raw.tagline === "string" ? raw.tagline : "",
    heroHeadline: typeof raw.heroHeadline === "string" ? raw.heroHeadline : "",
    heroSubheadline:
      typeof raw.heroSubheadline === "string" ? raw.heroSubheadline : "",
    announcementText:
      typeof raw.announcementText === "string" ? raw.announcementText : "",
    announcementHref:
      typeof raw.announcementHref === "string" ? raw.announcementHref : "",
    contactEmail:
      typeof raw.contactEmail === "string" ? raw.contactEmail : "",
  };
}

function buildSeedMockUsers(): AdminUserDetail[] {
  const now = "2026-12-02T09:00:00.000Z";
  return [
    {
      id: "usr_mock_admin_1",
      name: "Amina Okafor",
      email: "amina.admin@quill.africa",
      emailVerified: true,
      image: null,
      role: "admin",
      status: "active",
      banned: false,
      banReason: null,
      banExpires: null,
      createdAt: "2026-09-01T08:00:00.000Z",
      updatedAt: now,
      activeSessionCount: 2,
      authoredContentCount: 3,
      linkedAuthor: { id: "aut_amina", name: "Amina Okafor", slug: "amina-okafor" },
      providers: ["credential"],
    },
    {
      id: "usr_mock_editor_1",
      name: "Kwame Mensah",
      email: "kwame.editor@quill.africa",
      emailVerified: true,
      image: null,
      role: "editor",
      status: "active",
      banned: false,
      banReason: null,
      banExpires: null,
      createdAt: "2026-09-12T10:30:00.000Z",
      updatedAt: now,
      activeSessionCount: 1,
      authoredContentCount: 6,
      linkedAuthor: { id: "aut_kwame", name: "Kwame Mensah", slug: "kwame-mensah" },
      providers: ["credential"],
    },
    {
      id: "usr_mock_writer_1",
      name: "Zainab Diallo",
      email: "zainab.writer@quill.africa",
      emailVerified: true,
      image: null,
      role: "writer",
      status: "active",
      banned: false,
      banReason: null,
      banExpires: null,
      createdAt: "2026-10-03T14:15:00.000Z",
      updatedAt: now,
      activeSessionCount: 1,
      authoredContentCount: 4,
      linkedAuthor: { id: "aut_zainab", name: "Zainab Diallo", slug: "zainab-diallo" },
      providers: ["credential"],
    },
    {
      id: "usr_mock_reader_1",
      name: "Tunde Adeyemi",
      email: "tunde.reader@quill.africa",
      emailVerified: true,
      image: null,
      role: "reader",
      status: "active",
      banned: false,
      banReason: null,
      banExpires: null,
      createdAt: "2026-11-11T16:40:00.000Z",
      updatedAt: now,
      activeSessionCount: 1,
      authoredContentCount: 0,
      linkedAuthor: null,
      providers: ["credential"],
    },
  ];
}

function buildSeedMockContent(): AdminContentItem[] {
  const now = "2026-12-02T11:00:00.000Z";
  return [
    {
      id: "cnt_mock_1",
      slug: "pan-african-climate-finance-desk",
      contentType: "article",
      title: "Inside East Africa's Sovereign Climate Bond Playbook",
      summary:
        "How regional treasuries are structuring blended green bonds with local institutional buyers.",
      category: { id: "cat_policy", name: "Policy & Economy", slug: "policy-economy" },
      author: { id: "aut_zainab", name: "Zainab Diallo", slug: "zainab-diallo" },
      topics: ["Climate Finance", "East Africa"],
      region: "East Africa",
      readingTimeMinutes: 7,
      status: "published",
      publishedAt: "2026-11-28T08:00:00.000Z",
      seoTitle: "Inside East Africa's Sovereign Climate Bond Playbook | Quill",
      seoDescription:
        "How regional treasuries structure green bonds across Kenya, Rwanda, and Uganda.",
      createdAt: "2026-11-20T09:00:00.000Z",
      updatedAt: now,
    },
    {
      id: "cnt_mock_2",
      slug: "west-african-grid-micro-utilities",
      contentType: "news",
      title: "Micro-Utilities Expand Solar Cold-Chain Hubs Across Senegal",
      summary:
        "Rural cooperatives partner with solar operators to cut post-harvest losses across farming corridors.",
      category: { id: "cat_energy", name: "Energy", slug: "energy" },
      author: { id: "aut_zainab", name: "Zainab Diallo", slug: "zainab-diallo" },
      topics: ["Solar", "Agriculture"],
      region: "West Africa",
      readingTimeMinutes: 4,
      status: "submitted",
      publishedAt: null,
      seoTitle: null,
      seoDescription: null,
      createdAt: "2026-12-01T12:00:00.000Z",
      updatedAt: now,
    },
  ];
}

function buildSeedMockAuditLogs(): AdminAuditLogEntry[] {
  return [
    {
      id: "aud_mock_1",
      actorUserId: "usr_mock_admin_1",
      actor: { id: "usr_mock_admin_1", name: "Amina Okafor", role: "admin" },
      action: "admin.user.role_updated",
      entityType: "user",
      entityId: "usr_mock_editor_1",
      details: { previousRole: "writer", nextRole: "editor", reason: "Editorial desk lead" },
      createdAt: "2026-12-01T15:20:00.000Z",
    },
    {
      id: "aud_mock_2",
      actorUserId: "usr_mock_editor_1",
      actor: { id: "usr_mock_editor_1", name: "Kwame Mensah", role: "editor" },
      action: "editorial.publish",
      entityType: "content",
      entityId: "cnt_mock_1",
      details: { slug: "pan-african-climate-finance-desk", status: "published" },
      createdAt: "2026-11-28T08:00:00.000Z",
    },
  ];
}

function buildSeedMockSettings(): AdminSiteSettings {
  return {
    siteName: "Quill",
    tagline: "Independent journalism, intelligence, and opportunities for Africa.",
    heroHeadline: "Reporting the builders and institutions shaping Africa's next decade.",
    heroSubheadline:
      "Original investigative reporting, policy briefs, and verified fellowships curated for African readers worldwide.",
    announcementText: "Editorial submissions for Q1 fellowships are open.",
    announcementHref: "/discover",
    contactEmail: "quillorganization@gmail.com",
  };
}

export function createQuillAdminClient(
  options: CreateAdminClientOptions = {}
): QuillAdminClient {
  const http = options.http ?? apiClient;
  const resolveDataSource = options.resolveDataSource ?? resolveConfiguredDataSource;

  let mockUsers = (options.initialMockUsers ?? buildSeedMockUsers()).map((u) => ({
    ...u,
    providers: [...u.providers],
  }));
  let mockContent = (options.initialMockContent ?? buildSeedMockContent()).map((c) => ({
    ...c,
    topics: [...c.topics],
  }));
  let mockAuditLogs = (options.initialMockAuditLogs ?? buildSeedMockAuditLogs()).map(
    (entry) => ({
      ...entry,
      details: { ...entry.details },
    })
  );
  let mockSettings: AdminSiteSettings = {
    ...(options.initialMockSettings ?? buildSeedMockSettings()),
  };

  async function resolveMockActor(): Promise<MockAdminActor> {
    if (options.getMockActor) {
      return options.getMockActor();
    }
    const session = await authClient.getSession();
    return {
      authenticated: Boolean(session.authenticated && session.user),
      role: session.user?.role ?? null,
      emailVerified: session.user?.emailVerified,
      userId: session.user?.id,
      name: session.user?.name,
    };
  }

  async function assertMockAdminAccess(): Promise<MockAdminActor> {
    const actor = await resolveMockActor();
    if (!actor.authenticated) {
      throw new ApiError({
        code: "UNAUTHORIZED",
        message: "Please sign in with an administrator account to continue.",
        status: 401,
        url: "mock://admin",
      });
    }
    if (actor.emailVerified === false) {
      throw new ApiError({
        code: "EMAIL_NOT_VERIFIED",
        message: "Verify your email address before performing administrative actions.",
        status: 403,
        url: "mock://admin",
      });
    }
    if (!isAuthorizedAdminRole(actor.role)) {
      throw new ApiError({
        code: "FORBIDDEN",
        message: "Administrator privileges are required.",
        status: 403,
        url: "mock://admin",
      });
    }
    return actor;
  }

  function paginateMock<T>(items: T[], page = 1, pageSize = 20): {
    items: T[];
    pagination: AdminPaginationMeta;
  } {
    const safePage = Math.max(1, page);
    const safeSize = Math.max(1, Math.min(50, pageSize));
    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / safeSize));
    const offset = (safePage - 1) * safeSize;
    return {
      items: items.slice(offset, offset + safeSize),
      pagination: {
        page: safePage,
        pageSize: safeSize,
        total,
        totalPages,
        hasNextPage: safePage < totalPages,
        hasPreviousPage: safePage > 1,
      },
    };
  }

  return {
    async getDashboard(): Promise<AdminDashboardOverview> {
      if (resolveDataSource() === "mock") {
        await assertMockAdminAccess();
        const byRole: Record<AuthRole, number> = {
          reader: 0,
          writer: 0,
          editor: 0,
          admin: 0,
        };
        let verifiedCount = 0;
        let suspendedCount = 0;
        for (const u of mockUsers) {
          byRole[u.role] = (byRole[u.role] ?? 0) + 1;
          if (u.emailVerified) verifiedCount += 1;
          if (u.status === "suspended") suspendedCount += 1;
        }
        return {
          users: {
            total: mockUsers.length,
            verifiedCount,
            suspendedCount,
            byRole,
          },
          content: {
            total: mockContent.length,
            publishedCount: mockContent.filter((c) => c.status === "published").length,
            draftCount: mockContent.filter((c) => c.status === "draft").length,
            submittedCount: mockContent.filter((c) => c.status === "submitted").length,
            inReviewCount: mockContent.filter((c) => c.status === "in_review").length,
            revisionRequestedCount: mockContent.filter(
              (c) => c.status === "revision_requested"
            ).length,
            approvedCount: mockContent.filter((c) => c.status === "approved").length,
            archivedCount: mockContent.filter((c) => c.status === "archived").length,
          },
          recentAudit: mockAuditLogs.slice(0, 10),
        };
      }

      const raw = await http.get<unknown>("/admin/dashboard", {
        credentials: "include",
      });
      if (!isRecord(raw) || !isRecord(raw.users) || !isRecord(raw.content)) {
        throwInvalidResponse("/admin/dashboard", "Invalid admin dashboard payload.");
      }

      const byRoleRaw = isRecord(raw.users.byRole) ? raw.users.byRole : {};
      const recentAuditRaw = Array.isArray(raw.recentAudit) ? raw.recentAudit : [];

      return {
        users: {
          total: readInt(raw.users.total),
          verifiedCount: readInt(raw.users.verifiedCount),
          suspendedCount: readInt(raw.users.suspendedCount),
          byRole: {
            reader: readInt(byRoleRaw.reader),
            writer: readInt(byRoleRaw.writer),
            editor: readInt(byRoleRaw.editor),
            admin: readInt(byRoleRaw.admin),
          },
        },
        content: {
          total: readInt(raw.content.total),
          publishedCount: readInt(raw.content.publishedCount),
          draftCount: readInt(raw.content.draftCount),
          submittedCount: readInt(raw.content.submittedCount),
          inReviewCount: readInt(raw.content.inReviewCount),
          revisionRequestedCount: readInt(raw.content.revisionRequestedCount),
          approvedCount: readInt(raw.content.approvedCount),
          archivedCount: readInt(raw.content.archivedCount),
        },
        recentAudit: recentAuditRaw.map((entry) =>
          mapAuditEntry(entry, "/admin/dashboard")
        ),
      };
    },

    async listUsers(params: AdminUsersParams = {}): Promise<PaginatedAdminUsers> {
      if (resolveDataSource() === "mock") {
        await assertMockAdminAccess();
        const filtered = mockUsers.filter((u) => {
          if (params.role && params.role !== "all" && u.role !== params.role) {
            return false;
          }
          if (params.status && params.status !== "all" && u.status !== params.status) {
            return false;
          }
          if (params.q?.trim()) {
            const q = params.q.trim().toLowerCase();
            if (
              !u.name.toLowerCase().includes(q) &&
              !u.email.toLowerCase().includes(q)
            ) {
              return false;
            }
          }
          return true;
        });
        return paginateMock(filtered, params.page, params.pageSize);
      }

      const raw = await http.get<unknown>("/admin/users", {
        credentials: "include",
        params: {
          role: params.role && params.role !== "all" ? params.role : undefined,
          status:
            params.status && params.status !== "all" ? params.status : undefined,
          q: params.q?.trim() || undefined,
          page: params.page,
          pageSize: params.pageSize,
        },
      });
      if (!isRecord(raw) || !Array.isArray(raw.items)) {
        throwInvalidResponse("/admin/users", "Invalid admin user directory payload.");
      }

      return {
        items: raw.items.map((item) => mapAdminUserItem(item, "/admin/users")),
        pagination: mapPaginationMeta(raw.pagination, "/admin/users"),
      };
    },

    async getUserDetail(id: string): Promise<AdminUserDetail> {
      const normalizedId = id.trim();
      if (!normalizedId) {
        throwValidationError("/admin/users", "A user ID is required.");
      }

      if (resolveDataSource() === "mock") {
        await assertMockAdminAccess();
        const found = mockUsers.find((u) => u.id === normalizedId);
        if (!found) {
          throw new ApiError({
            code: "NOT_FOUND",
            message: "User account not found.",
            status: 404,
            url: `mock://admin/users/${normalizedId}`,
          });
        }
        return { ...found, providers: [...found.providers] };
      }

      const path = `/admin/users/${encodeURIComponent(normalizedId)}`;
      const raw = await http.get<unknown>(path, { credentials: "include" });
      if (!isRecord(raw) || !raw.user) {
        throwInvalidResponse(path, "Invalid admin user detail payload.");
      }
      return mapAdminUserDetail(raw.user, path);
    },

    async updateUserRole(
      id: string,
      input: AdminRoleUpdateInput
    ): Promise<AdminUserDetail> {
      const normalizedId = id.trim();
      const validation = validateRoleAssignmentInput(input);
      if (!validation.valid || !validation.data) {
        throwValidationError(
          `/admin/users/${normalizedId}/role`,
          validation.message || "Invalid role update input."
        );
      }

      if (resolveDataSource() === "mock") {
        const actor = await assertMockAdminAccess();
        const idx = mockUsers.findIndex((u) => u.id === normalizedId);
        if (idx === -1) {
          throw new ApiError({
            code: "NOT_FOUND",
            message: "User account not found.",
            status: 404,
            url: `mock://admin/users/${normalizedId}/role`,
          });
        }
        const target = mockUsers[idx];
        if (actor.userId && actor.userId === target.id && validation.data.role !== "admin") {
          throw new ApiError({
            code: "FORBIDDEN",
            message: "Administrators cannot demote their own account.",
            status: 403,
            url: `mock://admin/users/${normalizedId}/role`,
          });
        }
        const activeAdmins = mockUsers.filter(
          (u) => u.role === "admin" && u.status === "active"
        ).length;
        if (
          target.role === "admin" &&
          target.status === "active" &&
          validation.data.role !== "admin" &&
          activeAdmins <= 1
        ) {
          throw new ApiError({
            code: "CONFLICT",
            message: "Cannot remove the final active administrator.",
            status: 409,
            url: `mock://admin/users/${normalizedId}/role`,
          });
        }

        const updated: AdminUserDetail = {
          ...target,
          role: validation.data.role,
          updatedAt: new Date().toISOString(),
        };
        mockUsers = mockUsers.map((u, i) => (i === idx ? updated : u));
        mockAuditLogs = [
          {
            id: `aud_mock_${mockAuditLogs.length + 1}`,
            actorUserId: actor.userId ?? null,
            actor: actor.userId
              ? { id: actor.userId, name: actor.name ?? "Admin", role: "admin" }
              : null,
            action: "admin.user.role_updated",
            entityType: "user",
            entityId: target.id,
            details: {
              previousRole: target.role,
              nextRole: validation.data.role,
              ...(validation.data.reason ? { reason: validation.data.reason } : {}),
            },
            createdAt: new Date().toISOString(),
          },
          ...mockAuditLogs,
        ];
        return updated;
      }

      const path = `/admin/users/${encodeURIComponent(normalizedId)}/role`;
      const raw = await http.patch<unknown>(path, validation.data, {
        credentials: "include",
      });
      if (!isRecord(raw) || !raw.user) {
        throwInvalidResponse(path, "Invalid role update response.");
      }
      return mapAdminUserDetail(raw.user, path);
    },

    async updateUserStatus(
      id: string,
      input: AdminAccountStatusInput
    ): Promise<AdminUserDetail> {
      const normalizedId = id.trim();
      const validation = validateAccountStatusInput(input);
      if (!validation.valid || !validation.data) {
        throwValidationError(
          `/admin/users/${normalizedId}/status`,
          validation.message || "Invalid account status update."
        );
      }

      if (resolveDataSource() === "mock") {
        const actor = await assertMockAdminAccess();
        const idx = mockUsers.findIndex((u) => u.id === normalizedId);
        if (idx === -1) {
          throw new ApiError({
            code: "NOT_FOUND",
            message: "User account not found.",
            status: 404,
            url: `mock://admin/users/${normalizedId}/status`,
          });
        }
        const target = mockUsers[idx];
        const suspending = validation.data.action === "suspend";
        if (suspending && actor.userId && actor.userId === target.id) {
          throw new ApiError({
            code: "FORBIDDEN",
            message: "Administrators cannot suspend their own account.",
            status: 403,
            url: `mock://admin/users/${normalizedId}/status`,
          });
        }
        const activeAdmins = mockUsers.filter(
          (u) => u.role === "admin" && u.status === "active"
        ).length;
        if (
          suspending &&
          target.role === "admin" &&
          target.status === "active" &&
          activeAdmins <= 1
        ) {
          throw new ApiError({
            code: "CONFLICT",
            message: "Cannot suspend the final active administrator.",
            status: 409,
            url: `mock://admin/users/${normalizedId}/status`,
          });
        }

        const now = new Date();
        const banExpires =
          suspending && validation.data.expiresInDays
            ? new Date(
                now.getTime() + validation.data.expiresInDays * 24 * 60 * 60 * 1000
              ).toISOString()
            : null;
        const updated: AdminUserDetail = {
          ...target,
          status: suspending ? "suspended" : "active",
          banned: suspending,
          banReason: suspending ? validation.data.reason ?? null : null,
          banExpires,
          activeSessionCount: suspending ? 0 : target.activeSessionCount,
          updatedAt: now.toISOString(),
        };
        mockUsers = mockUsers.map((u, i) => (i === idx ? updated : u));
        mockAuditLogs = [
          {
            id: `aud_mock_${mockAuditLogs.length + 1}`,
            actorUserId: actor.userId ?? null,
            actor: actor.userId
              ? { id: actor.userId, name: actor.name ?? "Admin", role: "admin" }
              : null,
            action: suspending
              ? "admin.user.suspended"
              : "admin.user.reactivated",
            entityType: "user",
            entityId: target.id,
            details: {
              action: validation.data.action,
              ...(validation.data.reason ? { reason: validation.data.reason } : {}),
            },
            createdAt: now.toISOString(),
          },
          ...mockAuditLogs,
        ];
        return updated;
      }

      const path = `/admin/users/${encodeURIComponent(normalizedId)}/status`;
      const raw = await http.patch<unknown>(path, validation.data, {
        credentials: "include",
      });
      if (!isRecord(raw) || !raw.user) {
        throwInvalidResponse(path, "Invalid account status response.");
      }
      return mapAdminUserDetail(raw.user, path);
    },

    async listContent(params: AdminContentParams = {}): Promise<PaginatedAdminContent> {
      if (resolveDataSource() === "mock") {
        await assertMockAdminAccess();
        const filtered = mockContent.filter((item) => {
          if (params.status && params.status !== "all" && item.status !== params.status) {
            return false;
          }
          if (
            params.type &&
            params.type !== "all" &&
            item.contentType !== params.type
          ) {
            return false;
          }
          if (params.q?.trim()) {
            const q = params.q.trim().toLowerCase();
            if (
              !item.title.toLowerCase().includes(q) &&
              !item.summary.toLowerCase().includes(q)
            ) {
              return false;
            }
          }
          return true;
        });
        return paginateMock(filtered, params.page, params.pageSize);
      }

      const raw = await http.get<unknown>("/admin/content", {
        credentials: "include",
        params: {
          status:
            params.status && params.status !== "all" ? params.status : undefined,
          type: params.type && params.type !== "all" ? params.type : undefined,
          q: params.q?.trim() || undefined,
          page: params.page,
          pageSize: params.pageSize,
        },
      });
      if (!isRecord(raw) || !Array.isArray(raw.items)) {
        throwInvalidResponse(
          "/admin/content",
          "Invalid admin content directory payload."
        );
      }

      return {
        items: raw.items.map((item) =>
          mapAdminContentItem(item, "/admin/content")
        ),
        pagination: mapPaginationMeta(raw.pagination, "/admin/content"),
      };
    },

    async updateContent(
      id: string,
      input: AdminContentUpdateInput
    ): Promise<{ id: string; slug: string }> {
      const normalizedId = id.trim();
      const validation = validateAdminContentEditInput(
        input as AdminContentUpdateInput & Record<string, unknown>
      );
      if (!validation.valid || !validation.data) {
        throwValidationError(
          `/admin/content/${normalizedId}`,
          validation.message || "Invalid content update."
        );
      }

      if (resolveDataSource() === "mock") {
        const actor = await assertMockAdminAccess();
        const idx = mockContent.findIndex((c) => c.id === normalizedId);
        if (idx === -1) {
          throw new ApiError({
            code: "NOT_FOUND",
            message: "Content item not found.",
            status: 404,
            url: `mock://admin/content/${normalizedId}`,
          });
        }
        const current = mockContent[idx];
        const updated: AdminContentItem = {
          ...current,
          ...(validation.data.title !== undefined ? { title: validation.data.title } : {}),
          ...(validation.data.summary !== undefined
            ? { summary: validation.data.summary }
            : {}),
          ...(validation.data.seoTitle !== undefined
            ? { seoTitle: validation.data.seoTitle || null }
            : {}),
          ...(validation.data.seoDescription !== undefined
            ? { seoDescription: validation.data.seoDescription || null }
            : {}),
          ...(validation.data.region !== undefined
            ? { region: validation.data.region || null }
            : {}),
          updatedAt: new Date().toISOString(),
        };
        mockContent = mockContent.map((c, i) => (i === idx ? updated : c));
        mockAuditLogs = [
          {
            id: `aud_mock_${mockAuditLogs.length + 1}`,
            actorUserId: actor.userId ?? null,
            actor: actor.userId
              ? { id: actor.userId, name: actor.name ?? "Admin", role: "admin" }
              : null,
            action: "content.update",
            entityType: "content",
            entityId: updated.id,
            details: { slug: updated.slug, status: updated.status },
            createdAt: new Date().toISOString(),
          },
          ...mockAuditLogs,
        ];
        return { id: updated.id, slug: updated.slug };
      }

      const path = `/admin/content/${encodeURIComponent(normalizedId)}`;
      const raw = await http.patch<unknown>(path, validation.data, {
        credentials: "include",
      });
      if (!isRecord(raw) || typeof raw.id !== "string") {
        throwInvalidResponse(path, "Invalid content update response.");
      }
      return {
        id: raw.id,
        slug: typeof raw.slug === "string" ? raw.slug : "",
      };
    },

    async listAuditLogs(
      params: AdminAuditLogParams = {}
    ): Promise<PaginatedAdminAuditLogs> {
      if (resolveDataSource() === "mock") {
        await assertMockAdminAccess();
        const filtered = mockAuditLogs.filter((entry) => {
          if (
            params.action?.trim() &&
            !entry.action.toLowerCase().includes(params.action.trim().toLowerCase())
          ) {
            return false;
          }
          if (
            params.actorUserId?.trim() &&
            entry.actorUserId !== params.actorUserId.trim()
          ) {
            return false;
          }
          if (
            params.entityType?.trim() &&
            entry.entityType !== params.entityType.trim()
          ) {
            return false;
          }
          if (params.q?.trim()) {
            const q = params.q.trim().toLowerCase();
            if (
              !entry.action.toLowerCase().includes(q) &&
              !entry.entityId.toLowerCase().includes(q) &&
              !entry.entityType.toLowerCase().includes(q)
            ) {
              return false;
            }
          }
          return true;
        });
        return paginateMock(filtered, params.page, params.pageSize);
      }

      const raw = await http.get<unknown>("/admin/audit-log", {
        credentials: "include",
        params: {
          action: params.action?.trim() || undefined,
          actorUserId: params.actorUserId?.trim() || undefined,
          entityType: params.entityType?.trim() || undefined,
          from: params.from?.trim() || undefined,
          to: params.to?.trim() || undefined,
          q: params.q?.trim() || undefined,
          page: params.page,
          pageSize: params.pageSize,
        },
      });
      if (!isRecord(raw) || !Array.isArray(raw.items)) {
        throwInvalidResponse("/admin/audit-log", "Invalid audit log payload.");
      }

      return {
        items: raw.items.map((entry) =>
          mapAuditEntry(entry, "/admin/audit-log")
        ),
        pagination: mapPaginationMeta(raw.pagination, "/admin/audit-log"),
      };
    },

    async getSettings(): Promise<AdminSettingsPayload> {
      if (resolveDataSource() === "mock") {
        const actor = await assertMockAdminAccess();
        const staffUsers: AdminStaffSummary[] = mockUsers
          .filter((u) => u.role === "admin" || u.role === "editor")
          .map((u) => ({
            id: u.id,
            name: u.name,
            email: u.email,
            role: u.role,
            createdAt: u.createdAt,
          }));
        return {
          settings: { ...mockSettings },
          staffUsers,
          currentRole: actor.role ?? "admin",
        };
      }

      const raw = await http.get<unknown>("/admin/settings", {
        credentials: "include",
      });
      if (!isRecord(raw) || !raw.settings) {
        throwInvalidResponse("/admin/settings", "Invalid admin settings payload.");
      }
      const staffRaw = Array.isArray(raw.staffUsers) ? raw.staffUsers : [];
      const staffUsers: AdminStaffSummary[] = staffRaw
        .filter((item): item is Record<string, unknown> => isRecord(item))
        .map((item) => ({
          id: String(item.id ?? ""),
          name: String(item.name ?? "Staff"),
          email: String(item.email ?? ""),
          role: isValidAdminRole(item.role) ? item.role : "editor",
          createdAt: String(item.createdAt ?? new Date().toISOString()),
        }));

      return {
        settings: mapSettingsObject(raw.settings, "/admin/settings"),
        staffUsers,
        currentRole: isValidAdminRole(raw.currentRole)
          ? raw.currentRole
          : "admin",
      };
    },

    async updateSettings(input: AdminSiteSettings): Promise<AdminSiteSettings> {
      const validation = validateAdminSettingsInput(input);
      if (!validation.valid || !validation.data) {
        throwValidationError(
          "/admin/settings",
          validation.message || "Invalid site settings."
        );
      }

      if (resolveDataSource() === "mock") {
        const actor = await assertMockAdminAccess();
        mockSettings = { ...validation.data };
        mockAuditLogs = [
          {
            id: `aud_mock_${mockAuditLogs.length + 1}`,
            actorUserId: actor.userId ?? null,
            actor: actor.userId
              ? { id: actor.userId, name: actor.name ?? "Admin", role: "admin" }
              : null,
            action: "settings.update",
            entityType: "site_settings",
            entityId: "general",
            details: {},
            createdAt: new Date().toISOString(),
          },
          ...mockAuditLogs,
        ];
        return { ...mockSettings };
      }

      const raw = await http.patch<unknown>("/admin/settings", validation.data, {
        credentials: "include",
      });
      return mapSettingsObject(raw, "/admin/settings");
    },
  };
}

export const adminClient = createQuillAdminClient();
