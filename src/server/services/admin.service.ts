import {
  and,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  account,
  auditLogs,
  authors,
  contents,
  session,
  user,
} from "@/server/db/schema";
import {
  executeAdminAccountStatusUpdate,
  executeAdminRoleUpdate,
  type AdminUserMutationPorts,
} from "@/server/lib/admin/user-mutation-engine";
import { logAuditEvent } from "@/server/lib/audit";
import type { AuthenticatedUserSession } from "@/server/lib/auth-guards";
import { syncAdminMutationToSupabase } from "@/server/lib/supabase/auth-bridge";
import { computePaginationMeta, normalizePagination } from "@/server/lib/query-helpers";
import { isUserBanned, type UserRole } from "@/server/lib/roles";
import {
  sanitizeAuditDetails,
  type ParsedAdminAuditLogQuery,
  type ParsedAdminUsersQuery,
} from "@/server/lib/validation/admin";
import { ContentServiceError } from "@/server/types/service";

export interface AdminUserListItem {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: UserRole;
  status: "active" | "suspended";
  banned: boolean;
  banReason: string | null;
  banExpires: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserDetailRecord extends AdminUserListItem {
  activeSessionCount: number;
  authoredContentCount: number;
  linkedAuthor: {
    id: string;
    name: string;
    slug: string;
  } | null;
  providers: string[];
}

export interface AdminAuditLogEntry {
  id: string;
  actorUserId: string | null;
  actor: {
    id: string;
    name: string;
    role: string;
  } | null;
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
    byRole: Record<UserRole, number>;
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

export interface PaginatedAdminUsersResult {
  items: AdminUserListItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export interface PaginatedAdminAuditLogResult {
  items: AdminAuditLogEntry[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

const SAFE_USER_COLUMNS = {
  id: user.id,
  name: user.name,
  email: user.email,
  emailVerified: user.emailVerified,
  image: user.image,
  role: user.role,
  banned: user.banned,
  banReason: user.banReason,
  banExpires: user.banExpires,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
};

function mapSafeUserRow(row: {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: string;
  banned: boolean | null;
  banReason: string | null;
  banExpires: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): AdminUserListItem {
  const suspended = isUserBanned({
    banned: row.banned,
    banExpires: row.banExpires,
  });
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    emailVerified: Boolean(row.emailVerified),
    image: row.image ?? null,
    role: row.role as UserRole,
    status: suspended ? "suspended" : "active",
    banned: suspended,
    banReason: suspended ? row.banReason ?? null : null,
    banExpires: suspended && row.banExpires ? row.banExpires.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function hydrateAuditLogRows(
  rows: (typeof auditLogs.$inferSelect)[]
): Promise<AdminAuditLogEntry[]> {
  if (rows.length === 0) return [];
  const db = getDb();
  const actorIds = Array.from(
    new Set(rows.map((r) => r.actorUserId).filter((id): id is string => Boolean(id)))
  );
  const actorRows =
    actorIds.length > 0
      ? await db
          .select({ id: user.id, name: user.name, role: user.role })
          .from(user)
          .where(inArray(user.id, actorIds))
      : [];

  const actorMap = new Map(actorRows.map((a) => [a.id, a]));
  return rows.map((row) => {
    const actor = row.actorUserId ? actorMap.get(row.actorUserId) ?? null : null;
    return {
      id: row.id,
      actorUserId: row.actorUserId ?? null,
      actor: actor ? { id: actor.id, name: actor.name, role: actor.role } : null,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      details: sanitizeAuditDetails(row.details),
      createdAt: row.createdAt.toISOString(),
    };
  });
}

function createAdminMutationPorts(): AdminUserMutationPorts {
  const db = getDb();
  return {
    async execute<TRow extends Record<string, unknown>>(
      query: Parameters<typeof db.execute>[0]
    ) {
      const res = await db.execute(query);
      return { rows: (res.rows ?? []) as TRow[] };
    },
    logAuditEvent,
  };
}

export async function getAdminDashboardOverview(): Promise<AdminDashboardOverview> {
  const db = getDb();
  const now = new Date();

  const [userStatsRows, contentStatsRows, recentAuditRows] = await Promise.all([
    db
      .select({
        total: sql<number>`count(*)::int`,
        verifiedCount: sql<number>`count(*) filter (where ${user.emailVerified} = true)::int`,
        suspendedCount: sql<number>`count(*) filter (where ${user.banned} = true and (${user.banExpires} is null or ${user.banExpires} > ${now}))::int`,
        readerCount: sql<number>`count(*) filter (where ${user.role} = 'reader')::int`,
        writerCount: sql<number>`count(*) filter (where ${user.role} = 'writer')::int`,
        editorCount: sql<number>`count(*) filter (where ${user.role} = 'editor')::int`,
        adminCount: sql<number>`count(*) filter (where ${user.role} = 'admin')::int`,
      })
      .from(user),
    db
      .select({
        total: sql<number>`count(*)::int`,
        publishedCount: sql<number>`count(*) filter (where ${contents.status} = 'published')::int`,
        draftCount: sql<number>`count(*) filter (where ${contents.status} = 'draft')::int`,
        submittedCount: sql<number>`count(*) filter (where ${contents.status} = 'submitted')::int`,
        inReviewCount: sql<number>`count(*) filter (where ${contents.status} = 'in_review')::int`,
        revisionRequestedCount: sql<number>`count(*) filter (where ${contents.status} = 'revision_requested')::int`,
        approvedCount: sql<number>`count(*) filter (where ${contents.status} = 'approved')::int`,
        archivedCount: sql<number>`count(*) filter (where ${contents.status} = 'archived')::int`,
      })
      .from(contents),
    db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(10),
  ]);

  const u = userStatsRows[0];
  const c = contentStatsRows[0];

  return {
    users: {
      total: Number(u?.total ?? 0),
      verifiedCount: Number(u?.verifiedCount ?? 0),
      suspendedCount: Number(u?.suspendedCount ?? 0),
      byRole: {
        reader: Number(u?.readerCount ?? 0),
        writer: Number(u?.writerCount ?? 0),
        editor: Number(u?.editorCount ?? 0),
        admin: Number(u?.adminCount ?? 0),
      },
    },
    content: {
      total: Number(c?.total ?? 0),
      publishedCount: Number(c?.publishedCount ?? 0),
      draftCount: Number(c?.draftCount ?? 0),
      submittedCount: Number(c?.submittedCount ?? 0),
      inReviewCount: Number(c?.inReviewCount ?? 0),
      revisionRequestedCount: Number(c?.revisionRequestedCount ?? 0),
      approvedCount: Number(c?.approvedCount ?? 0),
      archivedCount: Number(c?.archivedCount ?? 0),
    },
    recentAudit: await hydrateAuditLogRows(recentAuditRows),
  };
}

export async function listAdminUsers(
  query: ParsedAdminUsersQuery
): Promise<PaginatedAdminUsersResult> {
  const db = getDb();
  const { page, pageSize, offset } = normalizePagination(
    query.page,
    query.pageSize
  );
  const now = new Date();
  const conditions = [];

  if (query.role !== "all") {
    conditions.push(eq(user.role, query.role));
  }
  if (query.status === "suspended") {
    conditions.push(
      sql`${user.banned} = true AND (${user.banExpires} IS NULL OR ${user.banExpires} > ${now})`
    );
  } else if (query.status === "active") {
    conditions.push(
      sql`(${user.banned} IS NOT TRUE OR (${user.banExpires} IS NOT NULL AND ${user.banExpires} <= ${now}))`
    );
  }
  if (query.q?.trim()) {
    const q = `%${query.q.trim()}%`;
    conditions.push(or(ilike(user.name, q), ilike(user.email, q))!);
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(user)
      .where(whereClause),
    db
      .select(SAFE_USER_COLUMNS)
      .from(user)
      .where(whereClause)
      .orderBy(desc(user.createdAt))
      .limit(pageSize)
      .offset(offset),
  ]);

  return {
    items: rows.map(mapSafeUserRow),
    pagination: computePaginationMeta(
      page,
      pageSize,
      Number(countRows[0]?.total ?? 0)
    ),
  };
}

export async function getAdminUserDetail(
  targetUserId: string
): Promise<AdminUserDetailRecord> {
  const db = getDb();
  const now = new Date();
  const rows = await db
    .select(SAFE_USER_COLUMNS)
    .from(user)
    .where(eq(user.id, targetUserId))
    .limit(1);

  const row = rows[0];
  if (!row) {
    throw new ContentServiceError("NOT_FOUND", "User account not found.");
  }

  const [sessionCountRows, authorRows, contentCountRows, providerRows] =
    await Promise.all([
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(session)
        .where(
          and(eq(session.userId, targetUserId), sql`${session.expiresAt} > ${now}`)
        ),
      db
        .select({ id: authors.id, name: authors.name, slug: authors.slug })
        .from(authors)
        .where(eq(authors.userId, targetUserId))
        .limit(1),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(contents)
        .where(eq(contents.createdByUserId, targetUserId)),
      db
        .select({ providerId: account.providerId })
        .from(account)
        .where(eq(account.userId, targetUserId)),
    ]);

  return {
    ...mapSafeUserRow(row),
    activeSessionCount: Number(sessionCountRows[0]?.total ?? 0),
    authoredContentCount: Number(contentCountRows[0]?.total ?? 0),
    linkedAuthor: authorRows[0] ?? null,
    providers: Array.from(new Set(providerRows.map((p) => p.providerId))),
  };
}

export async function updateAdminUserRole(
  authSession: AuthenticatedUserSession,
  targetUserId: string,
  input: { role: UserRole; reason?: string | null }
): Promise<AdminUserDetailRecord> {
  await executeAdminRoleUpdate(createAdminMutationPorts(), {
    actorAdminId: authSession.user.id,
    targetUserId,
    nextRole: input.role,
    reason: input.reason,
  });
  await syncAdminMutationToSupabase({
    targetUserId,
    role: input.role,
  });
  return getAdminUserDetail(targetUserId);
}

export async function updateAdminUserStatus(
  authSession: AuthenticatedUserSession,
  targetUserId: string,
  input: {
    action: "suspend" | "reactivate";
    reason?: string | null;
    expiresInDays?: number | null;
  }
): Promise<AdminUserDetailRecord> {
  await executeAdminAccountStatusUpdate(createAdminMutationPorts(), {
    actorAdminId: authSession.user.id,
    targetUserId,
    action: input.action,
    reason: input.reason,
    expiresInDays: input.expiresInDays,
  });
  if (input.action === "suspend") {
    await syncAdminMutationToSupabase({
      targetUserId,
      revokeSessions: true,
    });
  }
  return getAdminUserDetail(targetUserId);
}

export async function listAdminAuditLogs(
  query: ParsedAdminAuditLogQuery
): Promise<PaginatedAdminAuditLogResult> {
  const db = getDb();
  const { page, pageSize, offset } = normalizePagination(
    query.page,
    query.pageSize
  );
  const conditions = [];

  if (query.action?.trim()) {
    conditions.push(ilike(auditLogs.action, `%${query.action.trim()}%`));
  }
  if (query.actorUserId?.trim()) {
    conditions.push(eq(auditLogs.actorUserId, query.actorUserId.trim()));
  }
  if (query.entityType?.trim()) {
    conditions.push(eq(auditLogs.entityType, query.entityType.trim()));
  }
  if (query.from) {
    conditions.push(gte(auditLogs.createdAt, query.from));
  }
  if (query.to) {
    conditions.push(lte(auditLogs.createdAt, query.to));
  }
  if (query.q?.trim()) {
    const q = `%${query.q.trim()}%`;
    conditions.push(
      or(
        ilike(auditLogs.action, q),
        ilike(auditLogs.entityType, q),
        ilike(auditLogs.entityId, q)
      )!
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRows, rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(auditLogs)
      .where(whereClause),
    db
      .select()
      .from(auditLogs)
      .where(whereClause)
      .orderBy(desc(auditLogs.createdAt))
      .limit(pageSize)
      .offset(offset),
  ]);

  return {
    items: await hydrateAuditLogRows(rows),
    pagination: computePaginationMeta(
      page,
      pageSize,
      Number(countRows[0]?.total ?? 0)
    ),
  };
}
