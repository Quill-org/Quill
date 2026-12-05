import crypto from "node:crypto";
import { and, asc, desc, eq, ilike, inArray, ne, or, sql } from "drizzle-orm";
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
import type { AuthenticatedUserSession } from "@/server/lib/auth-guards";
import { computePaginationMeta, normalizePagination } from "@/server/lib/query-helpers";
import { estimateReadingTime, slugify } from "@/server/lib/utils";
import { isWriterEditableStatus } from "@/server/lib/validation/editorial";
import type {
  ParsedWriterDraftListQuery,
  WriterContentType,
} from "@/server/lib/validation/writer";
import type { ContentStatus } from "@/server/types/domain";
import { ContentServiceError } from "@/server/types/service";

export interface WriterProfileRecord {
  id: string;
  name: string;
  slug: string;
  roleTitle: string | null;
  bio: string | null;
  avatarUrl: string | null;
  createdAt: string;
}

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

export interface WriterDraftRecord {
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
  status: ContentStatus;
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
}

export interface PaginatedWriterDraftsResult {
  items: WriterDraftRecord[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  summary: {
    totalCount: number;
    draftCount: number;
    submittedCount: number;
    inReviewCount: number;
    revisionRequestedCount: number;
    approvedCount: number;
    publishedCount: number;
  };
}

export interface WriterDraftCreatePayload {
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
  topics: string[];
  tagIds: string[];
  seoTitle?: string | null;
  seoDescription?: string | null;
}

export type WriterDraftUpdatePayload = Partial<WriterDraftCreatePayload>;

function mapAuthorRow(row: typeof authors.$inferSelect): WriterProfileRecord {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    roleTitle: row.roleTitle ?? null,
    bio: row.bio ?? null,
    avatarUrl: row.avatarUrl ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function resolveOrCreateWriterProfile(
  authSession: AuthenticatedUserSession
): Promise<WriterProfileRecord> {
  const db = getDb();
  const existing = await db
    .select()
    .from(authors)
    .where(eq(authors.userId, authSession.user.id))
    .limit(1);

  if (existing[0]) {
    return mapAuthorRow(existing[0]);
  }

  const baseSlug = slugify(authSession.user.name) || "contributor";
  const slugConflict = await db
    .select({ id: authors.id })
    .from(authors)
    .where(eq(authors.slug, baseSlug))
    .limit(1);

  const uniqueSlug =
    slugConflict.length > 0
      ? `${baseSlug}-${crypto.randomBytes(2).toString("hex")}`
      : baseSlug;

  const newId = `aut_${crypto.randomUUID()}`;
  await db
    .insert(authors)
    .values({
      id: newId,
      name: authSession.user.name.trim() || "Quill Contributor",
      slug: uniqueSlug,
      roleTitle: "Contributor",
      bio: null,
      avatarUrl: authSession.user.image ?? null,
      userId: authSession.user.id,
    })
    .onConflictDoNothing();

  const resolved = await db
    .select()
    .from(authors)
    .where(eq(authors.userId, authSession.user.id))
    .limit(1);

  if (!resolved[0]) {
    throw new ContentServiceError(
      "INTERNAL_ERROR",
      "Unable to initialize writer author profile."
    );
  }
  return mapAuthorRow(resolved[0]);
}

export async function updateWriterProfile(
  authSession: AuthenticatedUserSession,
  input: {
    name?: string;
    slug?: string;
    roleTitle?: string | null;
    bio?: string | null;
    avatarUrl?: string | null;
  }
): Promise<WriterProfileRecord> {
  const profile = await resolveOrCreateWriterProfile(authSession);
  const db = getDb();

  let nextSlug = profile.slug;
  if (input.slug !== undefined) {
    const cleanSlug = slugify(input.slug);
    if (!cleanSlug || cleanSlug.length < 2) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Author slug must contain at least 2 valid URL characters."
      );
    }
    const existingSlug = await db
      .select({ id: authors.id })
      .from(authors)
      .where(and(eq(authors.slug, cleanSlug), ne(authors.id, profile.id)))
      .limit(1);
    if (existingSlug.length > 0) {
      throw new ContentServiceError(
        "CONFLICT",
        "This author URL slug is already used by another profile."
      );
    }
    nextSlug = cleanSlug;
  }

  const updates: Partial<typeof authors.$inferInsert> = { slug: nextSlug };
  if (input.name !== undefined) updates.name = input.name.trim();
  if (input.roleTitle !== undefined)
    updates.roleTitle = input.roleTitle?.trim() || null;
  if (input.bio !== undefined) updates.bio = input.bio?.trim() || null;
  if (input.avatarUrl !== undefined)
    updates.avatarUrl = input.avatarUrl?.trim() || null;

  const updatedRows = await db
    .update(authors)
    .set(updates)
    .where(
      and(eq(authors.id, profile.id), eq(authors.userId, authSession.user.id))
    )
    .returning();

  if (!updatedRows[0]) {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Writer profile could not be found."
    );
  }

  return mapAuthorRow(updatedRows[0]);
}

async function assertValidTaxonomyReferences(
  categoryId: string | null | undefined,
  tagIds: string[] | undefined
): Promise<void> {
  const db = getDb();
  if (categoryId) {
    const cat = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, categoryId))
      .limit(1);
    if (cat.length === 0) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Selected category does not exist."
      );
    }
  }

  if (tagIds && tagIds.length > 0) {
    const uniqueTagIds = Array.from(new Set(tagIds));
    const foundTags = await db
      .select({ id: tags.id })
      .from(tags)
      .where(inArray(tags.id, uniqueTagIds));
    if (foundTags.length !== uniqueTagIds.length) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "One or more selected tags do not exist."
      );
    }
  }
}

async function hydrateDraftRecords(
  rows: (typeof contents.$inferSelect)[]
): Promise<WriterDraftRecord[]> {
  if (rows.length === 0) return [];
  const db = getDb();
  const draftIds = rows.map((row) => row.id);
  const categoryIds = Array.from(
    new Set(rows.map((r) => r.categoryId).filter((v): v is string => Boolean(v)))
  );

  const [catRows, ctRows, reviewRows] = await Promise.all([
    categoryIds.length > 0
      ? db
          .select({ id: categories.id, name: categories.name })
          .from(categories)
          .where(inArray(categories.id, categoryIds))
      : Promise.resolve([]),
    db
      .select({ contentId: contentTags.contentId, tagId: contentTags.tagId })
      .from(contentTags)
      .where(inArray(contentTags.contentId, draftIds)),
    db
      .select({
        id: editorialReviews.id,
        contentId: editorialReviews.contentId,
        roundNumber: editorialReviews.roundNumber,
        status: editorialReviews.status,
        writerNote: editorialReviews.writerNote,
        feedback: editorialReviews.feedback,
        reviewerName: userTable.name,
        submittedAt: editorialReviews.submittedAt,
        reviewStartedAt: editorialReviews.reviewStartedAt,
        reviewedAt: editorialReviews.reviewedAt,
        publishedAt: editorialReviews.publishedAt,
      })
      .from(editorialReviews)
      .leftJoin(userTable, eq(editorialReviews.reviewerUserId, userTable.id))
      .where(inArray(editorialReviews.contentId, draftIds))
      .orderBy(
        desc(editorialReviews.roundNumber),
        asc(editorialReviews.createdAt)
      ),
  ]);

  const catNameMap = new Map(catRows.map((c) => [c.id, c.name]));
  const tagIdsMap = new Map<string, string[]>();
  for (const row of ctRows) {
    const list = tagIdsMap.get(row.contentId) ?? [];
    list.push(row.tagId);
    tagIdsMap.set(row.contentId, list);
  }

  // Note: Never project `internalNotes` or private editor metadata into writer DTOs.
  const reviewMap = new Map<string, WriterReviewRecord[]>();
  for (const rev of reviewRows) {
    const list = reviewMap.get(rev.contentId) ?? [];
    list.push({
      id: rev.id,
      roundNumber: rev.roundNumber,
      status: rev.status,
      writerNote: rev.writerNote ?? null,
      feedback: rev.feedback ?? null,
      reviewerName: rev.reviewerName ?? null,
      submittedAt: rev.submittedAt.toISOString(),
      reviewStartedAt: rev.reviewStartedAt
        ? rev.reviewStartedAt.toISOString()
        : null,
      reviewedAt: rev.reviewedAt ? rev.reviewedAt.toISOString() : null,
      publishedAt: rev.publishedAt ? rev.publishedAt.toISOString() : null,
    });
    reviewMap.set(rev.contentId, list);
  }

  return rows.map((row) => {
    const reviews = reviewMap.get(row.id) ?? [];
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
      authorId: row.authorId ?? null,
      region: row.region ?? null,
      sourceName: row.sourceName ?? null,
      sourceUrl: row.sourceUrl ?? null,
      topics: Array.isArray(row.topics) ? row.topics : [],
      tagIds: tagIdsMap.get(row.id) ?? [],
      readingTimeMinutes: row.readingTimeMinutes,
      status: row.status as ContentStatus,
      isEditable: isWriterEditableStatus(row.status),
      canDelete: row.status === "draft",
      canSubmit: row.status === "draft",
      canResubmit: row.status === "revision_requested",
      latestReview: reviews[0] ?? null,
      reviews,
      seoTitle: row.seoTitle ?? null,
      seoDescription: row.seoDescription ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export async function listWriterDrafts(
  userId: string,
  query: ParsedWriterDraftListQuery
): Promise<PaginatedWriterDraftsResult> {
  const db = getDb();
  const { page, pageSize, offset } = normalizePagination(
    query.page,
    query.pageSize
  );

  const conditions = [eq(contents.createdByUserId, userId)];
  if (query.type !== "all") {
    conditions.push(eq(contents.contentType, query.type));
  }
  if (query.status !== "all") {
    conditions.push(eq(contents.status, query.status));
  }
  if (query.q?.trim()) {
    const q = `%${query.q.trim()}%`;
    conditions.push(
      or(ilike(contents.title, q), ilike(contents.summary, q))!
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
        totalCount: sql<number>`count(*)::int`,
        draftCount: sql<number>`count(*) filter (where ${contents.status} = 'draft')::int`,
        submittedCount: sql<number>`count(*) filter (where ${contents.status} = 'submitted')::int`,
        inReviewCount: sql<number>`count(*) filter (where ${contents.status} = 'in_review')::int`,
        revisionRequestedCount: sql<number>`count(*) filter (where ${contents.status} = 'revision_requested')::int`,
        approvedCount: sql<number>`count(*) filter (where ${contents.status} = 'approved')::int`,
        publishedCount: sql<number>`count(*) filter (where ${contents.status} = 'published')::int`,
      })
      .from(contents)
      .where(eq(contents.createdByUserId, userId)),
  ]);

  const total = Number(countRows[0]?.total ?? 0);
  const items = await hydrateDraftRecords(rows);

  return {
    items,
    pagination: computePaginationMeta(page, pageSize, total),
    summary: {
      totalCount: Number(summaryRows[0]?.totalCount ?? 0),
      draftCount: Number(summaryRows[0]?.draftCount ?? 0),
      submittedCount: Number(summaryRows[0]?.submittedCount ?? 0),
      inReviewCount: Number(summaryRows[0]?.inReviewCount ?? 0),
      revisionRequestedCount: Number(
        summaryRows[0]?.revisionRequestedCount ?? 0
      ),
      approvedCount: Number(summaryRows[0]?.approvedCount ?? 0),
      publishedCount: Number(summaryRows[0]?.publishedCount ?? 0),
    },
  };
}

export async function getOwnedWriterDraft(
  userId: string,
  draftId: string
): Promise<WriterDraftRecord> {
  const rows = await getDb()
    .select()
    .from(contents)
    .where(and(eq(contents.id, draftId), eq(contents.createdByUserId, userId)))
    .limit(1);

  if (!rows[0]) {
    throw new ContentServiceError("NOT_FOUND", "Draft not found.");
  }

  const hydrated = await hydrateDraftRecords(rows);
  return hydrated[0];
}

export async function createWriterDraft(
  authSession: AuthenticatedUserSession,
  input: WriterDraftCreatePayload
): Promise<WriterDraftRecord> {
  const [writerProfile] = await Promise.all([
    resolveOrCreateWriterProfile(authSession),
    assertValidTaxonomyReferences(input.categoryId, input.tagIds),
  ]);

  const db = getDb();
  let finalSlug: string;

  if (input.slug) {
    const cleaned = slugify(input.slug);
    if (!cleaned || cleaned.length < 2) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Slug must contain at least 2 lowercase alphanumeric characters."
      );
    }
    const existingSlug = await db
      .select({ id: contents.id })
      .from(contents)
      .where(eq(contents.slug, cleaned))
      .limit(1);
    if (existingSlug.length > 0) {
      throw new ContentServiceError(
        "CONFLICT",
        "This slug is already in use by another content entry."
      );
    }
    finalSlug = cleaned;
  } else {
    const derived = slugify(input.title);
    if (!derived || derived.length < 2) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Unable to derive a valid URL slug from the title."
      );
    }
    const existingSlug = await db
      .select({ id: contents.id })
      .from(contents)
      .where(eq(contents.slug, derived))
      .limit(1);
    finalSlug =
      existingSlug.length > 0
        ? `${derived}-${crypto.randomBytes(2).toString("hex")}`
        : derived;
  }

  const id = `cnt_${crypto.randomUUID()}`;
  const uniqueTagIds = Array.from(new Set(input.tagIds));
  const insertDraft = db.insert(contents).values({
    id,
    slug: finalSlug,
    contentType: input.contentType,
    title: input.title,
    summary: input.summary,
    bodyMarkdown: input.bodyMarkdown,
    coverImageUrl: input.coverImageUrl || null,
    coverImageAlt: input.coverImageAlt || null,
    categoryId: input.categoryId || null,
    authorId: writerProfile.id,
    region: input.region || null,
    sourceName: input.sourceName || null,
    sourceUrl: input.sourceUrl || null,
    sources: [],
    topics: input.topics,
    placements: [],
    readingTimeMinutes: estimateReadingTime(input.bodyMarkdown),
    status: "draft",
    publishedAt: null,
    scheduledFor: null,
    seoTitle: input.seoTitle || null,
    seoDescription: input.seoDescription || null,
    createdByUserId: authSession.user.id,
  });

  if (uniqueTagIds.length > 0) {
    await db.batch([
      insertDraft,
      db
        .insert(contentTags)
        .values(uniqueTagIds.map((tagId) => ({ contentId: id, tagId })))
        .onConflictDoNothing(),
    ]);
  } else {
    await insertDraft;
  }

  return getOwnedWriterDraft(authSession.user.id, id);
}

export async function updateOwnedWriterDraft(
  userId: string,
  draftId: string,
  input: WriterDraftUpdatePayload
): Promise<WriterDraftRecord> {
  const db = getDb();
  const existingRows = await db
    .select()
    .from(contents)
    .where(and(eq(contents.id, draftId), eq(contents.createdByUserId, userId)))
    .limit(1);

  const current = existingRows[0];
  if (!current) {
    throw new ContentServiceError("NOT_FOUND", "Draft not found.");
  }
  if (!isWriterEditableStatus(current.status)) {
    throw new ContentServiceError(
      "CONFLICT",
      "Only entries in draft or revision-requested status can be edited in the writer workspace."
    );
  }

  await assertValidTaxonomyReferences(
    input.categoryId !== undefined ? input.categoryId : undefined,
    input.tagIds
  );

  let nextSlug = current.slug;
  if (input.slug !== undefined) {
    const cleaned = slugify(input.slug);
    if (!cleaned || cleaned.length < 2) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Slug must contain at least 2 lowercase alphanumeric characters."
      );
    }
    const existingSlug = await db
      .select({ id: contents.id })
      .from(contents)
      .where(and(eq(contents.slug, cleaned), ne(contents.id, draftId)))
      .limit(1);
    if (existingSlug.length > 0) {
      throw new ContentServiceError(
        "CONFLICT",
        "This slug is already in use by another content entry."
      );
    }
    nextSlug = cleaned;
  }

  const nextBody =
    input.bodyMarkdown !== undefined ? input.bodyMarkdown : current.bodyMarkdown;

  const updateQuery = db
    .update(contents)
    .set({
      slug: nextSlug,
      contentType: input.contentType ?? current.contentType,
      title: input.title ?? current.title,
      summary: input.summary ?? current.summary,
      bodyMarkdown: nextBody,
      readingTimeMinutes: estimateReadingTime(nextBody),
      coverImageUrl:
        input.coverImageUrl !== undefined
          ? input.coverImageUrl || null
          : current.coverImageUrl,
      coverImageAlt:
        input.coverImageAlt !== undefined
          ? input.coverImageAlt || null
          : current.coverImageAlt,
      categoryId:
        input.categoryId !== undefined
          ? input.categoryId || null
          : current.categoryId,
      region: input.region !== undefined ? input.region || null : current.region,
      sourceName:
        input.sourceName !== undefined
          ? input.sourceName || null
          : current.sourceName,
      sourceUrl:
        input.sourceUrl !== undefined
          ? input.sourceUrl || null
          : current.sourceUrl,
      topics: input.topics ?? current.topics,
      seoTitle:
        input.seoTitle !== undefined ? input.seoTitle || null : current.seoTitle,
      seoDescription:
        input.seoDescription !== undefined
          ? input.seoDescription || null
          : current.seoDescription,
    })
    .where(
      and(
        eq(contents.id, draftId),
        eq(contents.createdByUserId, userId),
        inArray(contents.status, ["draft", "revision_requested"])
      )
    );

  if (input.tagIds !== undefined) {
    const uniqueTagIds = Array.from(new Set(input.tagIds));
    const clearTags = db
      .delete(contentTags)
      .where(eq(contentTags.contentId, draftId));

    if (uniqueTagIds.length > 0) {
      await db.batch([
        updateQuery,
        clearTags,
        db
          .insert(contentTags)
          .values(uniqueTagIds.map((tagId) => ({ contentId: draftId, tagId })))
          .onConflictDoNothing(),
      ]);
    } else {
      await db.batch([updateQuery, clearTags]);
    }
  } else {
    await updateQuery;
  }

  return getOwnedWriterDraft(userId, draftId);
}

export async function deleteOwnedWriterDraft(
  userId: string,
  draftId: string
): Promise<{ deleted: true; id: string }> {
  const db = getDb();
  const existingRows = await db
    .select({ id: contents.id, status: contents.status })
    .from(contents)
    .where(and(eq(contents.id, draftId), eq(contents.createdByUserId, userId)))
    .limit(1);

  const current = existingRows[0];
  if (!current) {
    throw new ContentServiceError("NOT_FOUND", "Draft not found.");
  }
  if (current.status !== "draft") {
    throw new ContentServiceError(
      "CONFLICT",
      "Only entries with draft status can be deleted from your drafts."
    );
  }

  const deleted = await db
    .delete(contents)
    .where(
      and(
        eq(contents.id, draftId),
        eq(contents.createdByUserId, userId),
        eq(contents.status, "draft")
      )
    )
    .returning({ id: contents.id });

  if (!deleted[0]) {
    throw new ContentServiceError("NOT_FOUND", "Draft not found.");
  }

  return { deleted: true, id: deleted[0].id };
}
