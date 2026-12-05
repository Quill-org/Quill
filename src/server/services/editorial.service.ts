import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  ne,
  or,
  sql,
} from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  authors,
  categories,
  contents,
  contentTags,
  editorialReviews,
  tags,
  user as userTable,
} from "@/server/db/schema";
import { logAuditEvent } from "@/server/lib/audit";
import type { AuthenticatedUserSession } from "@/server/lib/auth-guards";
import {
  executeApproveSubmission,
  executeArchiveSubmission,
  executeBeginReview,
  executePublishSubmission,
  executeReleaseReview,
  executeRequestRevisions,
  executeResubmitDraft,
  executeSubmitDraft,
  type EditorialWorkflowPorts,
} from "@/server/lib/editorial/workflow-engine";
import { computePaginationMeta, normalizePagination } from "@/server/lib/query-helpers";
import type { ParsedEditorialQueueQuery } from "@/server/lib/validation/editorial";
import type { WriterContentType } from "@/server/lib/validation/writer";
import { revalidatePublicContent } from "@/server/services/cache";
import {
  getOwnedWriterDraft,
  type WriterDraftRecord,
} from "@/server/services/writer.service";
import type { ContentStatus } from "@/server/types/domain";
import { ContentServiceError } from "@/server/types/service";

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

export interface EditorialSubmissionRecord {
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
  author: {
    id: string;
    name: string;
    slug: string;
    roleTitle: string | null;
    avatarUrl: string | null;
  } | null;
  writerUser: {
    id: string;
    name: string;
  } | null;
  assignedReviewer: {
    id: string;
    name: string;
  } | null;
  region: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  topics: string[];
  tagIds: string[];
  tags: Array<{ id: string; name: string; slug: string }>;
  readingTimeMinutes: number;
  status: ContentStatus;
  publishedAt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  latestReview: EditorialReviewHistoryItem | null;
  reviews: EditorialReviewHistoryItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedEditorialQueueResult {
  items: EditorialSubmissionRecord[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  summary: {
    submittedCount: number;
    inReviewCount: number;
    revisionRequestedCount: number;
    approvedCount: number;
    publishedCount: number;
    archivedCount: number;
  };
}

async function hydrateEditorialSubmissions(
  rows: (typeof contents.$inferSelect)[]
): Promise<EditorialSubmissionRecord[]> {
  if (rows.length === 0) return [];
  const db = getDb();
  const contentIds = rows.map((r) => r.id);
  const categoryIds = Array.from(
    new Set(rows.map((r) => r.categoryId).filter((v): v is string => Boolean(v)))
  );
  const authorIds = Array.from(
    new Set(rows.map((r) => r.authorId).filter((v): v is string => Boolean(v)))
  );

  const [catRows, authRows, ctRows, revRows] = await Promise.all([
    categoryIds.length > 0
      ? db
          .select({ id: categories.id, name: categories.name })
          .from(categories)
          .where(inArray(categories.id, categoryIds))
      : Promise.resolve([]),
    authorIds.length > 0
      ? db
          .select({
            id: authors.id,
            name: authors.name,
            slug: authors.slug,
            roleTitle: authors.roleTitle,
            avatarUrl: authors.avatarUrl,
          })
          .from(authors)
          .where(inArray(authors.id, authorIds))
      : Promise.resolve([]),
    db
      .select({
        contentId: contentTags.contentId,
        tag: {
          id: tags.id,
          name: tags.name,
          slug: tags.slug,
        },
      })
      .from(contentTags)
      .innerJoin(tags, eq(contentTags.tagId, tags.id))
      .where(inArray(contentTags.contentId, contentIds)),
    db
      .select()
      .from(editorialReviews)
      .where(inArray(editorialReviews.contentId, contentIds))
      .orderBy(
        desc(editorialReviews.roundNumber),
        asc(editorialReviews.createdAt)
      ),
  ]);

  const userIds = Array.from(
    new Set(
      [
        ...rows.map((r) => r.createdByUserId),
        ...revRows.flatMap((rev) => [
          rev.writerUserId,
          rev.reviewerUserId,
          rev.approvedByUserId,
          rev.publishedByUserId,
        ]),
      ].filter((id): id is string => Boolean(id))
    )
  );

  const userRows =
    userIds.length > 0
      ? await db
          .select({ id: userTable.id, name: userTable.name })
          .from(userTable)
          .where(inArray(userTable.id, userIds))
      : [];

  const userNameMap = new Map(userRows.map((u) => [u.id, u.name]));
  const catNameMap = new Map(catRows.map((c) => [c.id, c.name]));
  const authorMap = new Map(authRows.map((a) => [a.id, a]));

  const tagMap = new Map<
    string,
    Array<{ id: string; name: string; slug: string }>
  >();
  for (const row of ctRows) {
    const list = tagMap.get(row.contentId) ?? [];
    list.push(row.tag);
    tagMap.set(row.contentId, list);
  }

  const reviewMap = new Map<string, EditorialReviewHistoryItem[]>();
  for (const rev of revRows) {
    const list = reviewMap.get(rev.contentId) ?? [];
    list.push({
      id: rev.id,
      contentId: rev.contentId,
      roundNumber: rev.roundNumber,
      status: rev.status,
      writerUserId: rev.writerUserId ?? null,
      writerName: rev.writerUserId
        ? userNameMap.get(rev.writerUserId) ?? null
        : null,
      reviewerUserId: rev.reviewerUserId ?? null,
      reviewerName: rev.reviewerUserId
        ? userNameMap.get(rev.reviewerUserId) ?? null
        : null,
      approvedByUserId: rev.approvedByUserId ?? null,
      approvedByName: rev.approvedByUserId
        ? userNameMap.get(rev.approvedByUserId) ?? null
        : null,
      publishedByUserId: rev.publishedByUserId ?? null,
      publishedByName: rev.publishedByUserId
        ? userNameMap.get(rev.publishedByUserId) ?? null
        : null,
      writerNote: rev.writerNote ?? null,
      feedback: rev.feedback ?? null,
      internalNotes: rev.internalNotes ?? null,
      submittedAt: rev.submittedAt.toISOString(),
      reviewStartedAt: rev.reviewStartedAt
        ? rev.reviewStartedAt.toISOString()
        : null,
      reviewedAt: rev.reviewedAt ? rev.reviewedAt.toISOString() : null,
      publishedAt: rev.publishedAt ? rev.publishedAt.toISOString() : null,
      createdAt: rev.createdAt.toISOString(),
      updatedAt: rev.updatedAt.toISOString(),
    });
    reviewMap.set(rev.contentId, list);
  }

  return rows.map((row) => {
    const reviews = reviewMap.get(row.id) ?? [];
    const latestReview = reviews[0] ?? null;
    const itemTags = tagMap.get(row.id) ?? [];
    const author = row.authorId ? authorMap.get(row.authorId) ?? null : null;

    return {
      id: row.id,
      slug: row.slug,
      contentType: row.contentType as WriterContentType,
      title: row.title,
      summary: row.summary,
      bodyMarkdown: row.bodyMarkdown,
      coverImageUrl: row.coverImageUrl ?? null,
      coverImageAlt: row.coverImageAlt ?? null,
      categoryId: row.categoryId ?? null,
      categoryName: row.categoryId ? catNameMap.get(row.categoryId) ?? null : null,
      author: author
        ? {
            id: author.id,
            name: author.name,
            slug: author.slug,
            roleTitle: author.roleTitle ?? null,
            avatarUrl: author.avatarUrl ?? null,
          }
        : null,
      writerUser: row.createdByUserId
        ? {
            id: row.createdByUserId,
            name: userNameMap.get(row.createdByUserId) ?? "Contributor",
          }
        : null,
      assignedReviewer:
        latestReview?.reviewerUserId && row.status === "in_review"
          ? {
              id: latestReview.reviewerUserId,
              name: latestReview.reviewerName ?? "Editor",
            }
          : null,
      region: row.region ?? null,
      sourceName: row.sourceName ?? null,
      sourceUrl: row.sourceUrl ?? null,
      topics: Array.isArray(row.topics) ? row.topics : [],
      tagIds: itemTags.map((t) => t.id),
      tags: itemTags,
      readingTimeMinutes: row.readingTimeMinutes,
      status: row.status as ContentStatus,
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      seoTitle: row.seoTitle ?? null,
      seoDescription: row.seoDescription ?? null,
      latestReview,
      reviews,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

function createDrizzleWorkflowPorts(): EditorialWorkflowPorts {
  const db = getDb();
  return {
    async loadContentSnapshot(contentId, options) {
      const conditions = [eq(contents.id, contentId)];
      if (options?.ownerUserId) {
        conditions.push(eq(contents.createdByUserId, options.ownerUserId));
      }

      const rows = await db
        .select({
          id: contents.id,
          slug: contents.slug,
          title: contents.title,
          summary: contents.summary,
          bodyMarkdown: contents.bodyMarkdown,
          status: contents.status,
          createdByUserId: contents.createdByUserId,
        })
        .from(contents)
        .where(and(...conditions))
        .limit(1);

      const current = rows[0];
      if (!current) return null;

      const latestRounds = await db
        .select({ reviewerUserId: editorialReviews.reviewerUserId })
        .from(editorialReviews)
        .where(eq(editorialReviews.contentId, contentId))
        .orderBy(desc(editorialReviews.roundNumber))
        .limit(1);

      return {
        ...current,
        latestReviewerUserId: latestRounds[0]?.reviewerUserId ?? null,
      };
    },
    async execute<TRow extends Record<string, unknown>>(query: Parameters<typeof db.execute>[0]) {
      const res = await db.execute(query);
      return { rows: (res.rows ?? []) as TRow[] };
    },
    logAuditEvent,
    revalidatePublicPaths: (paths) => revalidatePublicContent(paths),
  };
}

function toActor(authSession: AuthenticatedUserSession) {
  return {
    userId: authSession.user.id,
    role: authSession.user.role,
  };
}

export async function submitWriterDraft(
  authSession: AuthenticatedUserSession,
  draftId: string,
  input: { writerNote?: string | null }
): Promise<WriterDraftRecord> {
  await executeSubmitDraft(
    createDrizzleWorkflowPorts(),
    toActor(authSession),
    draftId,
    input
  );
  return getOwnedWriterDraft(authSession.user.id, draftId);
}

export async function resubmitWriterDraft(
  authSession: AuthenticatedUserSession,
  draftId: string,
  input: { writerNote?: string | null }
): Promise<WriterDraftRecord> {
  await executeResubmitDraft(
    createDrizzleWorkflowPorts(),
    toActor(authSession),
    draftId,
    input
  );
  return getOwnedWriterDraft(authSession.user.id, draftId);
}

export async function listEditorialQueue(
  actorUserId: string,
  query: ParsedEditorialQueueQuery
): Promise<PaginatedEditorialQueueResult> {
  const db = getDb();
  const { page, pageSize, offset } = normalizePagination(
    query.page,
    query.pageSize
  );

  // Security invariant: unsubmitted private writer drafts never enter the editorial queue.
  const conditions = [ne(contents.status, "draft")];

  if (query.status !== "all") {
    conditions.push(eq(contents.status, query.status));
  }
  if (query.type !== "all") {
    conditions.push(eq(contents.contentType, query.type));
  }
  if (query.assignedToMe) {
    const assignedSubquery = db
      .select({ contentId: editorialReviews.contentId })
      .from(editorialReviews)
      .where(
        and(
          eq(editorialReviews.reviewerUserId, actorUserId),
          eq(editorialReviews.status, "in_review")
        )
      );
    conditions.push(inArray(contents.id, assignedSubquery));
    conditions.push(eq(contents.status, "in_review"));
  }
  if (query.q?.trim()) {
    const q = `%${query.q.trim()}%`;
    conditions.push(
      or(
        ilike(contents.title, q),
        ilike(contents.summary, q),
        ilike(contents.slug, q)
      )!
    );
  }

  const whereClause = and(...conditions);

  const [countRows, rows, summaryRows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(contents)
      .where(whereClause),
    db
      .select()
      .from(contents)
      .where(whereClause)
      .orderBy(desc(contents.updatedAt))
      .limit(pageSize)
      .offset(offset),
    db
      .select({
        submittedCount: sql<number>`count(*) filter (where ${contents.status} = 'submitted')::int`,
        inReviewCount: sql<number>`count(*) filter (where ${contents.status} = 'in_review')::int`,
        revisionRequestedCount: sql<number>`count(*) filter (where ${contents.status} = 'revision_requested')::int`,
        approvedCount: sql<number>`count(*) filter (where ${contents.status} = 'approved')::int`,
        publishedCount: sql<number>`count(*) filter (where ${contents.status} = 'published')::int`,
        archivedCount: sql<number>`count(*) filter (where ${contents.status} = 'archived')::int`,
      })
      .from(contents)
      .where(ne(contents.status, "draft")),
  ]);

  const total = Number(countRows[0]?.total ?? 0);
  const items = await hydrateEditorialSubmissions(rows);

  return {
    items,
    pagination: computePaginationMeta(page, pageSize, total),
    summary: {
      submittedCount: Number(summaryRows[0]?.submittedCount ?? 0),
      inReviewCount: Number(summaryRows[0]?.inReviewCount ?? 0),
      revisionRequestedCount: Number(
        summaryRows[0]?.revisionRequestedCount ?? 0
      ),
      approvedCount: Number(summaryRows[0]?.approvedCount ?? 0),
      publishedCount: Number(summaryRows[0]?.publishedCount ?? 0),
      archivedCount: Number(summaryRows[0]?.archivedCount ?? 0),
    },
  };
}

export async function getEditorialSubmission(
  submissionId: string
): Promise<EditorialSubmissionRecord> {
  const rows = await getDb()
    .select()
    .from(contents)
    .where(and(eq(contents.id, submissionId), ne(contents.status, "draft")))
    .limit(1);

  if (!rows[0]) {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Editorial submission not found."
    );
  }

  const hydrated = await hydrateEditorialSubmissions(rows);
  return hydrated[0];
}

export async function getEditorialSubmissionHistory(
  submissionId: string
): Promise<{
  contentId: string;
  status: ContentStatus;
  reviews: EditorialReviewHistoryItem[];
}> {
  const detail = await getEditorialSubmission(submissionId);
  return {
    contentId: detail.id,
    status: detail.status,
    reviews: detail.reviews,
  };
}

export async function beginEditorialReview(
  authSession: AuthenticatedUserSession,
  submissionId: string
): Promise<EditorialSubmissionRecord> {
  await executeBeginReview(
    createDrizzleWorkflowPorts(),
    toActor(authSession),
    submissionId
  );
  return getEditorialSubmission(submissionId);
}

export async function releaseEditorialReview(
  authSession: AuthenticatedUserSession,
  submissionId: string
): Promise<EditorialSubmissionRecord> {
  await executeReleaseReview(
    createDrizzleWorkflowPorts(),
    toActor(authSession),
    submissionId
  );
  return getEditorialSubmission(submissionId);
}

export async function requestEditorialRevisions(
  authSession: AuthenticatedUserSession,
  submissionId: string,
  input: { feedback: string; internalNotes?: string | null }
): Promise<EditorialSubmissionRecord> {
  await executeRequestRevisions(
    createDrizzleWorkflowPorts(),
    toActor(authSession),
    submissionId,
    input
  );
  return getEditorialSubmission(submissionId);
}

export async function approveEditorialSubmission(
  authSession: AuthenticatedUserSession,
  submissionId: string,
  input: { feedback?: string | null; internalNotes?: string | null }
): Promise<EditorialSubmissionRecord> {
  await executeApproveSubmission(
    createDrizzleWorkflowPorts(),
    toActor(authSession),
    submissionId,
    input
  );
  return getEditorialSubmission(submissionId);
}

export async function publishEditorialSubmission(
  authSession: AuthenticatedUserSession,
  submissionId: string
): Promise<EditorialSubmissionRecord> {
  await executePublishSubmission(
    createDrizzleWorkflowPorts(),
    toActor(authSession),
    submissionId
  );
  return getEditorialSubmission(submissionId);
}

export async function archiveEditorialSubmission(
  authSession: AuthenticatedUserSession,
  submissionId: string
): Promise<EditorialSubmissionRecord> {
  await executeArchiveSubmission(
    createDrizzleWorkflowPorts(),
    toActor(authSession),
    submissionId
  );
  return getEditorialSubmission(submissionId);
}
