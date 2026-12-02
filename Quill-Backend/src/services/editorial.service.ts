import crypto from "node:crypto";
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
import { getDb } from "@/db";
import {
  authors,
  categories,
  contents,
  contentTags,
  editorialReviews,
  tags,
  user as userTable,
} from "@/db/schema";
import { logAuditEvent } from "@/lib/audit";
import type { AuthenticatedUserSession } from "@/lib/auth-guards";
import { validateSafeMarkdown } from "@/lib/markdown";
import { computePaginationMeta, normalizePagination } from "@/lib/query-helpers";
import {
  canTransitionEditorialStatus,
  type ParsedEditorialQueueQuery,
} from "@/lib/validation/editorial";
import type { WriterContentType } from "@/lib/validation/writer";
import { revalidatePublicContent } from "@/services/cache";
import {
  getOwnedWriterDraft,
  type WriterDraftRecord,
} from "@/services/writer.service";
import type { ContentStatus } from "@/types/domain";
import { ContentServiceError } from "@/types/service";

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

function assertSubmissionContentReady(content: typeof contents.$inferSelect) {
  if (content.title.trim().length < 3) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Submission title must be at least 3 characters before review."
    );
  }
  if (content.summary.trim().length < 10) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Submission summary must be at least 10 characters before review."
    );
  }
  if (content.bodyMarkdown.trim().length < 20) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Submission body must be at least 20 characters before review."
    );
  }
  const mdCheck = validateSafeMarkdown(content.bodyMarkdown);
  if (!mdCheck.valid) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      mdCheck.issues[0] ||
        "Submission Markdown contains unsafe URLs or unsupported HTML."
    );
  }
}

function assertNotSelfReview(
  content: typeof contents.$inferSelect,
  actorUserId: string,
  actionLabel: string
) {
  if (content.createdByUserId && content.createdByUserId === actorUserId) {
    throw new ContentServiceError(
      "FORBIDDEN",
      `You cannot ${actionLabel} your own submission.`
    );
  }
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

async function getLatestReviewRow(contentId: string) {
  const rows = await getDb()
    .select()
    .from(editorialReviews)
    .where(eq(editorialReviews.contentId, contentId))
    .orderBy(desc(editorialReviews.roundNumber))
    .limit(1);
  return rows[0] ?? null;
}

export async function submitWriterDraft(
  authSession: AuthenticatedUserSession,
  draftId: string,
  input: { writerNote?: string | null }
): Promise<WriterDraftRecord> {
  const db = getDb();
  const rows = await db
    .select()
    .from(contents)
    .where(
      and(
        eq(contents.id, draftId),
        eq(contents.createdByUserId, authSession.user.id)
      )
    )
    .limit(1);

  const current = rows[0];
  if (!current) {
    throw new ContentServiceError("NOT_FOUND", "Draft not found.");
  }
  if (!canTransitionEditorialStatus(current.status, "submit")) {
    throw new ContentServiceError(
      "CONFLICT",
      current.status === "revision_requested"
        ? "This entry has requested revisions. Use the resubmit action after updating it."
        : `Cannot submit content from '${current.status}' status.`
    );
  }

  assertSubmissionContentReady(current);

  const latestRound = await getLatestReviewRow(draftId);
  const nextRoundNumber = (latestRound?.roundNumber ?? 0) + 1;
  const now = new Date();
  const reviewId = `edr_${crypto.randomUUID()}`;

  const [updatedRows] = await db.batch([
    db
      .update(contents)
      .set({ status: "submitted" })
      .where(
        and(
          eq(contents.id, draftId),
          eq(contents.createdByUserId, authSession.user.id),
          eq(contents.status, "draft")
        )
      )
      .returning({ id: contents.id }),
    db.insert(editorialReviews).values({
      id: reviewId,
      contentId: draftId,
      roundNumber: nextRoundNumber,
      writerUserId: authSession.user.id,
      status: "submitted",
      writerNote: input.writerNote?.trim() || null,
      submittedAt: now,
    }),
  ]);

  if (!updatedRows[0]) {
    throw new ContentServiceError(
      "CONFLICT",
      "Draft status changed before submission completed."
    );
  }

  await logAuditEvent({
    actorUserId: authSession.user.id,
    action: "content.submitted",
    entityType: "content",
    entityId: draftId,
    details: { roundNumber: nextRoundNumber },
  });

  return getOwnedWriterDraft(authSession.user.id, draftId);
}

export async function resubmitWriterDraft(
  authSession: AuthenticatedUserSession,
  draftId: string,
  input: { writerNote?: string | null }
): Promise<WriterDraftRecord> {
  const db = getDb();
  const rows = await db
    .select()
    .from(contents)
    .where(
      and(
        eq(contents.id, draftId),
        eq(contents.createdByUserId, authSession.user.id)
      )
    )
    .limit(1);

  const current = rows[0];
  if (!current) {
    throw new ContentServiceError("NOT_FOUND", "Draft not found.");
  }
  if (!canTransitionEditorialStatus(current.status, "resubmit")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Only content in 'revision_requested' status can be resubmitted (current status: '${current.status}').`
    );
  }

  assertSubmissionContentReady(current);

  const latestRound = await getLatestReviewRow(draftId);
  const nextRoundNumber = (latestRound?.roundNumber ?? 0) + 1;
  const now = new Date();
  const reviewId = `edr_${crypto.randomUUID()}`;

  const [updatedRows] = await db.batch([
    db
      .update(contents)
      .set({ status: "submitted" })
      .where(
        and(
          eq(contents.id, draftId),
          eq(contents.createdByUserId, authSession.user.id),
          eq(contents.status, "revision_requested")
        )
      )
      .returning({ id: contents.id }),
    db.insert(editorialReviews).values({
      id: reviewId,
      contentId: draftId,
      roundNumber: nextRoundNumber,
      writerUserId: authSession.user.id,
      status: "submitted",
      writerNote: input.writerNote?.trim() || null,
      submittedAt: now,
    }),
  ]);

  if (!updatedRows[0]) {
    throw new ContentServiceError(
      "CONFLICT",
      "Content status changed before resubmission completed."
    );
  }

  await logAuditEvent({
    actorUserId: authSession.user.id,
    action: "content.resubmitted",
    entityType: "content",
    entityId: draftId,
    details: { roundNumber: nextRoundNumber },
  });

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
  const db = getDb();
  const rows = await db
    .select()
    .from(contents)
    .where(and(eq(contents.id, submissionId), ne(contents.status, "draft")))
    .limit(1);

  const current = rows[0];
  if (!current) {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Editorial submission not found."
    );
  }

  assertNotSelfReview(current, authSession.user.id, "review");

  if (!canTransitionEditorialStatus(current.status, "begin_review")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Cannot begin review from '${current.status}' status.`
    );
  }

  const latestRound = await getLatestReviewRow(submissionId);
  if (
    current.status === "in_review" &&
    latestRound?.reviewerUserId &&
    latestRound.reviewerUserId !== authSession.user.id
  ) {
    throw new ContentServiceError(
      "CONFLICT",
      "This submission is already claimed for review by another editor."
    );
  }

  const now = new Date();
  if (!latestRound) {
    const reviewId = `edr_${crypto.randomUUID()}`;
    const [updatedRows] = await db.batch([
      db
        .update(contents)
        .set({ status: "in_review" })
        .where(
          and(
            eq(contents.id, submissionId),
            eq(contents.status, current.status)
          )
        )
        .returning({ id: contents.id }),
      db.insert(editorialReviews).values({
        id: reviewId,
        contentId: submissionId,
        roundNumber: 1,
        writerUserId: current.createdByUserId ?? null,
        reviewerUserId: authSession.user.id,
        status: "in_review",
        submittedAt: current.createdAt,
        reviewStartedAt: now,
      }),
    ]);

    if (!updatedRows[0]) {
      throw new ContentServiceError(
        "CONFLICT",
        "Submission status changed before review started."
      );
    }
  } else {
    const [updatedRows] = await db.batch([
      db
        .update(contents)
        .set({ status: "in_review" })
        .where(
          and(
            eq(contents.id, submissionId),
            eq(contents.status, current.status)
          )
        )
        .returning({ id: contents.id }),
      db
        .update(editorialReviews)
        .set({
          status: "in_review",
          reviewerUserId: authSession.user.id,
          reviewStartedAt: latestRound.reviewStartedAt ?? now,
        })
        .where(eq(editorialReviews.id, latestRound.id)),
    ]);

    if (!updatedRows[0]) {
      throw new ContentServiceError(
        "CONFLICT",
        "Submission status changed before review started."
      );
    }
  }

  await logAuditEvent({
    actorUserId: authSession.user.id,
    action: "editorial.review_started",
    entityType: "content",
    entityId: submissionId,
    details: { fromStatus: current.status },
  });

  return getEditorialSubmission(submissionId);
}

export async function releaseEditorialReview(
  authSession: AuthenticatedUserSession,
  submissionId: string
): Promise<EditorialSubmissionRecord> {
  const db = getDb();
  const rows = await db
    .select()
    .from(contents)
    .where(and(eq(contents.id, submissionId), ne(contents.status, "draft")))
    .limit(1);

  const current = rows[0];
  if (!current) {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Editorial submission not found."
    );
  }

  if (!canTransitionEditorialStatus(current.status, "release")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Only submissions in 'in_review' status can be released (current: '${current.status}').`
    );
  }

  const latestRound = await getLatestReviewRow(submissionId);
  if (
    latestRound?.reviewerUserId &&
    latestRound.reviewerUserId !== authSession.user.id &&
    authSession.user.role !== "admin"
  ) {
    throw new ContentServiceError(
      "FORBIDDEN",
      "Only the assigned reviewer or an administrator can release this review assignment."
    );
  }

  if (latestRound) {
    const [updatedRows] = await db.batch([
      db
        .update(contents)
        .set({ status: "submitted" })
        .where(
          and(eq(contents.id, submissionId), eq(contents.status, "in_review"))
        )
        .returning({ id: contents.id }),
      db
        .update(editorialReviews)
        .set({
          status: "submitted",
          reviewerUserId: null,
        })
        .where(eq(editorialReviews.id, latestRound.id)),
    ]);

    if (!updatedRows[0]) {
      throw new ContentServiceError(
        "CONFLICT",
        "Submission state changed before release completed."
      );
    }
  } else {
    const updatedRows = await db
      .update(contents)
      .set({ status: "submitted" })
      .where(and(eq(contents.id, submissionId), eq(contents.status, "in_review")))
      .returning({ id: contents.id });
    if (!updatedRows[0]) {
      throw new ContentServiceError(
        "CONFLICT",
        "Submission state changed before release completed."
      );
    }
  }

  await logAuditEvent({
    actorUserId: authSession.user.id,
    action: "editorial.review_released",
    entityType: "content",
    entityId: submissionId,
  });

  return getEditorialSubmission(submissionId);
}

export async function requestEditorialRevisions(
  authSession: AuthenticatedUserSession,
  submissionId: string,
  input: { feedback: string; internalNotes?: string | null }
): Promise<EditorialSubmissionRecord> {
  const db = getDb();
  const rows = await db
    .select()
    .from(contents)
    .where(and(eq(contents.id, submissionId), ne(contents.status, "draft")))
    .limit(1);

  const current = rows[0];
  if (!current) {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Editorial submission not found."
    );
  }

  assertNotSelfReview(current, authSession.user.id, "request revisions on");

  if (!canTransitionEditorialStatus(current.status, "request_revision")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Begin reviewing this submission before requesting revisions (current status: '${current.status}').`
    );
  }

  const latestRound = await getLatestReviewRow(submissionId);
  if (
    latestRound?.reviewerUserId &&
    latestRound.reviewerUserId !== authSession.user.id &&
    authSession.user.role !== "admin"
  ) {
    throw new ContentServiceError(
      "CONFLICT",
      "This submission is assigned to another editor."
    );
  }

  const now = new Date();
  const cleanFeedback = input.feedback.trim();
  const cleanInternal = input.internalNotes?.trim() || null;

  if (latestRound) {
    const [updatedRows] = await db.batch([
      db
        .update(contents)
        .set({ status: "revision_requested" })
        .where(
          and(eq(contents.id, submissionId), eq(contents.status, "in_review"))
        )
        .returning({ id: contents.id }),
      db
        .update(editorialReviews)
        .set({
          status: "revision_requested",
          reviewerUserId: authSession.user.id,
          feedback: cleanFeedback,
          internalNotes: cleanInternal,
          reviewStartedAt: latestRound.reviewStartedAt ?? now,
          reviewedAt: now,
        })
        .where(eq(editorialReviews.id, latestRound.id)),
    ]);

    if (!updatedRows[0]) {
      throw new ContentServiceError(
        "CONFLICT",
        "Submission state changed before revision request completed."
      );
    }
  } else {
    const reviewId = `edr_${crypto.randomUUID()}`;
    const [updatedRows] = await db.batch([
      db
        .update(contents)
        .set({ status: "revision_requested" })
        .where(
          and(eq(contents.id, submissionId), eq(contents.status, "in_review"))
        )
        .returning({ id: contents.id }),
      db.insert(editorialReviews).values({
        id: reviewId,
        contentId: submissionId,
        roundNumber: 1,
        writerUserId: current.createdByUserId ?? null,
        reviewerUserId: authSession.user.id,
        status: "revision_requested",
        feedback: cleanFeedback,
        internalNotes: cleanInternal,
        submittedAt: current.createdAt,
        reviewStartedAt: now,
        reviewedAt: now,
      }),
    ]);

    if (!updatedRows[0]) {
      throw new ContentServiceError(
        "CONFLICT",
        "Submission state changed before revision request completed."
      );
    }
  }

  await logAuditEvent({
    actorUserId: authSession.user.id,
    action: "editorial.revisions_requested",
    entityType: "content",
    entityId: submissionId,
    details: { roundNumber: latestRound?.roundNumber ?? 1 },
  });

  return getEditorialSubmission(submissionId);
}

export async function approveEditorialSubmission(
  authSession: AuthenticatedUserSession,
  submissionId: string,
  input: { feedback?: string | null; internalNotes?: string | null }
): Promise<EditorialSubmissionRecord> {
  const db = getDb();
  const rows = await db
    .select()
    .from(contents)
    .where(and(eq(contents.id, submissionId), ne(contents.status, "draft")))
    .limit(1);

  const current = rows[0];
  if (!current) {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Editorial submission not found."
    );
  }

  assertNotSelfReview(current, authSession.user.id, "approve");

  if (!canTransitionEditorialStatus(current.status, "approve")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Begin reviewing this submission before approving it (current status: '${current.status}').`
    );
  }

  assertSubmissionContentReady(current);

  const latestRound = await getLatestReviewRow(submissionId);
  if (
    latestRound?.reviewerUserId &&
    latestRound.reviewerUserId !== authSession.user.id &&
    authSession.user.role !== "admin"
  ) {
    throw new ContentServiceError(
      "CONFLICT",
      "This submission is assigned to another editor."
    );
  }

  const now = new Date();
  const cleanFeedback = input.feedback?.trim() || null;
  const cleanInternal = input.internalNotes?.trim() || null;

  if (latestRound) {
    const [updatedRows] = await db.batch([
      db
        .update(contents)
        .set({ status: "approved" })
        .where(
          and(eq(contents.id, submissionId), eq(contents.status, "in_review"))
        )
        .returning({ id: contents.id }),
      db
        .update(editorialReviews)
        .set({
          status: "approved",
          reviewerUserId: latestRound.reviewerUserId ?? authSession.user.id,
          approvedByUserId: authSession.user.id,
          feedback: cleanFeedback ?? latestRound.feedback,
          internalNotes: cleanInternal ?? latestRound.internalNotes,
          reviewStartedAt: latestRound.reviewStartedAt ?? now,
          reviewedAt: now,
        })
        .where(eq(editorialReviews.id, latestRound.id)),
    ]);

    if (!updatedRows[0]) {
      throw new ContentServiceError(
        "CONFLICT",
        "Submission state changed before approval completed."
      );
    }
  } else {
    const reviewId = `edr_${crypto.randomUUID()}`;
    const [updatedRows] = await db.batch([
      db
        .update(contents)
        .set({ status: "approved" })
        .where(
          and(eq(contents.id, submissionId), eq(contents.status, "in_review"))
        )
        .returning({ id: contents.id }),
      db.insert(editorialReviews).values({
        id: reviewId,
        contentId: submissionId,
        roundNumber: 1,
        writerUserId: current.createdByUserId ?? null,
        reviewerUserId: authSession.user.id,
        approvedByUserId: authSession.user.id,
        status: "approved",
        feedback: cleanFeedback,
        internalNotes: cleanInternal,
        submittedAt: current.createdAt,
        reviewStartedAt: now,
        reviewedAt: now,
      }),
    ]);

    if (!updatedRows[0]) {
      throw new ContentServiceError(
        "CONFLICT",
        "Submission state changed before approval completed."
      );
    }
  }

  await logAuditEvent({
    actorUserId: authSession.user.id,
    action: "editorial.approved",
    entityType: "content",
    entityId: submissionId,
    details: { roundNumber: latestRound?.roundNumber ?? 1 },
  });

  return getEditorialSubmission(submissionId);
}

export async function publishEditorialSubmission(
  authSession: AuthenticatedUserSession,
  submissionId: string
): Promise<EditorialSubmissionRecord> {
  const db = getDb();
  const rows = await db
    .select()
    .from(contents)
    .where(and(eq(contents.id, submissionId), ne(contents.status, "draft")))
    .limit(1);

  const current = rows[0];
  if (!current) {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Editorial submission not found."
    );
  }

  if (
    authSession.user.role !== "admin" &&
    current.createdByUserId &&
    current.createdByUserId === authSession.user.id
  ) {
    throw new ContentServiceError(
      "FORBIDDEN",
      "Contributors cannot publish their own submissions."
    );
  }

  if (!canTransitionEditorialStatus(current.status, "publish")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Only approved submissions can be published (current status: '${current.status}').`
    );
  }

  assertSubmissionContentReady(current);

  const now = new Date();
  const serverPublishedAt = current.publishedAt ?? now;
  const latestRound = await getLatestReviewRow(submissionId);

  if (latestRound) {
    const [updatedRows] = await db.batch([
      db
        .update(contents)
        .set({
          status: "published",
          publishedAt: serverPublishedAt,
          scheduledFor: null,
        })
        .where(
          and(eq(contents.id, submissionId), eq(contents.status, "approved"))
        )
        .returning({ id: contents.id }),
      db
        .update(editorialReviews)
        .set({
          status: "published",
          publishedByUserId: authSession.user.id,
          publishedAt: serverPublishedAt,
        })
        .where(eq(editorialReviews.id, latestRound.id)),
    ]);

    if (!updatedRows[0]) {
      throw new ContentServiceError(
        "CONFLICT",
        "Submission status changed before publishing completed."
      );
    }
  } else {
    const updatedRows = await db
      .update(contents)
      .set({
        status: "published",
        publishedAt: serverPublishedAt,
        scheduledFor: null,
      })
      .where(
        and(eq(contents.id, submissionId), eq(contents.status, "approved"))
      )
      .returning({ id: contents.id });

    if (!updatedRows[0]) {
      throw new ContentServiceError(
        "CONFLICT",
        "Submission status changed before publishing completed."
      );
    }
  }

  revalidatePublicContent([`/articles/${current.slug}`]);
  await logAuditEvent({
    actorUserId: authSession.user.id,
    action: "editorial.published",
    entityType: "content",
    entityId: submissionId,
    details: { slug: current.slug },
  });

  return getEditorialSubmission(submissionId);
}

export async function archiveEditorialSubmission(
  authSession: AuthenticatedUserSession,
  submissionId: string
): Promise<EditorialSubmissionRecord> {
  const db = getDb();
  const rows = await db
    .select()
    .from(contents)
    .where(and(eq(contents.id, submissionId), ne(contents.status, "draft")))
    .limit(1);

  const current = rows[0];
  if (!current) {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Editorial submission not found."
    );
  }

  if (!canTransitionEditorialStatus(current.status, "archive")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Only published content can be archived (current status: '${current.status}').`
    );
  }

  const latestRound = await getLatestReviewRow(submissionId);
  if (latestRound) {
    const [updatedRows] = await db.batch([
      db
        .update(contents)
        .set({ status: "archived" })
        .where(
          and(eq(contents.id, submissionId), eq(contents.status, "published"))
        )
        .returning({ id: contents.id }),
      db
        .update(editorialReviews)
        .set({ status: "archived" })
        .where(eq(editorialReviews.id, latestRound.id)),
    ]);

    if (!updatedRows[0]) {
      throw new ContentServiceError(
        "CONFLICT",
        "Content status changed before archiving completed."
      );
    }
  } else {
    const updatedRows = await db
      .update(contents)
      .set({ status: "archived" })
      .where(
        and(eq(contents.id, submissionId), eq(contents.status, "published"))
      )
      .returning({ id: contents.id });

    if (!updatedRows[0]) {
      throw new ContentServiceError(
        "CONFLICT",
        "Content status changed before archiving completed."
      );
    }
  }

  revalidatePublicContent([`/articles/${current.slug}`]);
  await logAuditEvent({
    actorUserId: authSession.user.id,
    action: "editorial.archived",
    entityType: "content",
    entityId: submissionId,
    details: { slug: current.slug },
  });

  return getEditorialSubmission(submissionId);
}
