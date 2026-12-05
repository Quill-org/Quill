import crypto from "node:crypto";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  bookmarks,
  categories,
  contentReports,
  contents,
  favorites,
  opportunities,
} from "@/server/db/schema";
import { computePaginationMeta, normalizePagination } from "@/server/lib/query-helpers";
import type {
  EngagementContentType,
  EngagementDeleteSelector,
  ParsedEngagementListQuery,
  ReportReason,
} from "@/server/lib/validation/engagement";
import { ContentServiceError } from "@/server/types/service";

export type SavedCollectionKind = "bookmark" | "favorite";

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
}

export interface PaginatedEngagementResult {
  items: SavedEngagementItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

interface ResolvedTargetArticle {
  kind: "article";
  id: string;
  slug: string;
  contentType: "article" | "news" | "guide" | "discover";
  title: string;
  summary: string;
  category: string | null;
  region: string | null;
  readingTimeMinutes: number;
  status: string;
}

interface ResolvedTargetOpportunity {
  kind: "opportunity";
  id: string;
  slug: string;
  contentType: "opportunity";
  title: string;
  summary: string;
  opportunityType: string;
  providerName: string;
  deadlineType: string;
  deadlineAt: Date | null;
  status: string;
}

type ResolvedEngagementTarget =
  | ResolvedTargetArticle
  | ResolvedTargetOpportunity;

const PUBLIC_OPPORTUNITY_STATUSES = ["published", "closed", "expired"] as const;

function getEngagementTable(kind: SavedCollectionKind) {
  return kind === "bookmark" ? bookmarks : favorites;
}

async function resolvePublicEngagementTarget(
  contentType: EngagementContentType,
  rawIdentifier: string
): Promise<ResolvedEngagementTarget> {
  const db = getDb();
  const identifier = rawIdentifier.trim();

  if (contentType === "opportunity") {
    const rows = await db
      .select({
        id: opportunities.id,
        slug: opportunities.slug,
        title: opportunities.title,
        summary: opportunities.summary,
        opportunityType: opportunities.opportunityType,
        providerName: opportunities.providerName,
        deadlineType: opportunities.deadlineType,
        deadlineAt: opportunities.deadlineAt,
        status: opportunities.status,
      })
      .from(opportunities)
      .where(
        and(
          or(
            eq(opportunities.id, identifier),
            eq(opportunities.slug, identifier)
          ),
          inArray(opportunities.status, [...PUBLIC_OPPORTUNITY_STATUSES])
        )
      )
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw new ContentServiceError(
        "NOT_FOUND",
        "Opportunity not found or is no longer publicly available."
      );
    }

    return {
      kind: "opportunity",
      id: row.id,
      slug: row.slug,
      contentType: "opportunity",
      title: row.title,
      summary: row.summary,
      opportunityType: row.opportunityType,
      providerName: row.providerName,
      deadlineType: row.deadlineType,
      deadlineAt: row.deadlineAt,
      status: row.status,
    };
  }

  const rows = await db
    .select({
      id: contents.id,
      slug: contents.slug,
      contentType: contents.contentType,
      title: contents.title,
      summary: contents.summary,
      categoryName: categories.name,
      region: contents.region,
      readingTimeMinutes: contents.readingTimeMinutes,
      status: contents.status,
    })
    .from(contents)
    .leftJoin(categories, eq(contents.categoryId, categories.id))
    .where(
      and(
        or(eq(contents.id, identifier), eq(contents.slug, identifier)),
        eq(contents.status, "published")
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row) {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Content item not found or is not published."
    );
  }

  if (row.contentType !== contentType) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      `Expected contentType "${row.contentType}" for the specified content item.`
    );
  }

  return {
    kind: "article",
    id: row.id,
    slug: row.slug,
    contentType: row.contentType as "article" | "news" | "guide" | "discover",
    title: row.title,
    summary: row.summary,
    category: row.categoryName ?? null,
    region: row.region ?? null,
    readingTimeMinutes: row.readingTimeMinutes,
    status: row.status,
  };
}

function toSavedItemFromTarget(
  recordId: string,
  createdAt: Date,
  target: ResolvedEngagementTarget
): SavedEngagementItem {
  if (target.kind === "opportunity") {
    return {
      id: recordId,
      contentId: target.id,
      contentType: "opportunity",
      slug: target.slug,
      title: target.title,
      summary: target.summary,
      category: null,
      region: null,
      readingTimeMinutes: null,
      opportunityType: target.opportunityType,
      providerName: target.providerName,
      deadlineType: target.deadlineType,
      deadlineAt: target.deadlineAt ? target.deadlineAt.toISOString() : null,
      status: target.status,
      savedAt: createdAt.toISOString(),
    };
  }

  return {
    id: recordId,
    contentId: target.id,
    contentType: target.contentType,
    slug: target.slug,
    title: target.title,
    summary: target.summary,
    category: target.category,
    region: target.region,
    readingTimeMinutes: target.readingTimeMinutes,
    opportunityType: null,
    providerName: null,
    deadlineType: null,
    deadlineAt: null,
    status: target.status,
    savedAt: createdAt.toISOString(),
  };
}

export async function addSavedEngagement(
  kind: SavedCollectionKind,
  userId: string,
  input: { contentType: EngagementContentType; contentId: string }
): Promise<SavedEngagementItem> {
  const target = await resolvePublicEngagementTarget(
    input.contentType,
    input.contentId
  );
  const table = getEngagementTable(kind);
  const db = getDb();

  const existing = await db
    .select({ id: table.id })
    .from(table)
    .where(
      and(
        eq(table.userId, userId),
        target.kind === "opportunity"
          ? eq(table.opportunityId, target.id)
          : eq(table.contentId, target.id)
      )
    )
    .limit(1);

  if (existing.length > 0) {
    throw new ContentServiceError(
      "CONFLICT",
      kind === "bookmark"
        ? "This item is already in your bookmarks."
        : "This item is already marked as favorite."
    );
  }

  const recordId = `${kind === "bookmark" ? "bmk" : "fav"}_${crypto.randomUUID()}`;
  const inserted = await db
    .insert(table)
    .values({
      id: recordId,
      userId,
      contentType: target.contentType,
      contentId: target.kind === "article" ? target.id : null,
      opportunityId: target.kind === "opportunity" ? target.id : null,
    })
    .returning({ id: table.id, createdAt: table.createdAt });

  const row = inserted[0];
  return toSavedItemFromTarget(
    row?.id ?? recordId,
    row?.createdAt ?? new Date(),
    target
  );
}

export async function removeSavedEngagement(
  kind: SavedCollectionKind,
  userId: string,
  selector: EngagementDeleteSelector
): Promise<{ removed: true; id: string }> {
  const table = getEngagementTable(kind);
  const db = getDb();

  if ("id" in selector) {
    const deleted = await db
      .delete(table)
      .where(and(eq(table.id, selector.id), eq(table.userId, userId)))
      .returning({ id: table.id });

    if (deleted.length === 0) {
      throw new ContentServiceError(
        "NOT_FOUND",
        kind === "bookmark" ? "Bookmark not found." : "Favorite not found."
      );
    }

    return { removed: true, id: deleted[0].id };
  }

  const target = await resolvePublicEngagementTarget(
    selector.contentType,
    selector.contentId
  );
  const deleted = await db
    .delete(table)
    .where(
      and(
        eq(table.userId, userId),
        target.kind === "opportunity"
          ? eq(table.opportunityId, target.id)
          : eq(table.contentId, target.id)
      )
    )
    .returning({ id: table.id });

  if (deleted.length === 0) {
    throw new ContentServiceError(
      "NOT_FOUND",
      kind === "bookmark" ? "Bookmark not found." : "Favorite not found."
    );
  }

  return { removed: true, id: deleted[0].id };
}

export async function getSavedEngagementStatus(
  kind: SavedCollectionKind,
  userId: string,
  input: { contentType: EngagementContentType; contentId: string }
): Promise<{ saved: boolean; id: string | null }> {
  const target = await resolvePublicEngagementTarget(
    input.contentType,
    input.contentId
  );
  const table = getEngagementTable(kind);
  const rows = await getDb()
    .select({ id: table.id })
    .from(table)
    .where(
      and(
        eq(table.userId, userId),
        target.kind === "opportunity"
          ? eq(table.opportunityId, target.id)
          : eq(table.contentId, target.id)
      )
    )
    .limit(1);

  return {
    saved: Boolean(rows[0]),
    id: rows[0]?.id ?? null,
  };
}

export async function listSavedEngagement(
  kind: SavedCollectionKind,
  userId: string,
  query: ParsedEngagementListQuery
): Promise<PaginatedEngagementResult> {
  const table = getEngagementTable(kind);
  const db = getDb();
  const { page, pageSize, offset } = normalizePagination(
    query.page,
    query.pageSize
  );

  const conditions = [
    eq(table.userId, userId),
    or(
      eq(contents.status, "published"),
      inArray(opportunities.status, [...PUBLIC_OPPORTUNITY_STATUSES])
    ),
  ];

  if (query.type !== "all") {
    conditions.push(eq(table.contentType, query.type));
  }

  const whereClause = and(...conditions);

  const [countRows, rows] = await Promise.all([
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(table)
      .leftJoin(contents, eq(table.contentId, contents.id))
      .leftJoin(opportunities, eq(table.opportunityId, opportunities.id))
      .where(whereClause),
    db
      .select({
        id: table.id,
        contentType: table.contentType,
        createdAt: table.createdAt,
        articleId: contents.id,
        articleSlug: contents.slug,
        articleTitle: contents.title,
        articleSummary: contents.summary,
        articleRegion: contents.region,
        articleReadingTime: contents.readingTimeMinutes,
        articleStatus: contents.status,
        categoryName: categories.name,
        opportunityId: opportunities.id,
        opportunitySlug: opportunities.slug,
        opportunityTitle: opportunities.title,
        opportunitySummary: opportunities.summary,
        opportunityType: opportunities.opportunityType,
        opportunityProvider: opportunities.providerName,
        opportunityDeadlineType: opportunities.deadlineType,
        opportunityDeadlineAt: opportunities.deadlineAt,
        opportunityStatus: opportunities.status,
      })
      .from(table)
      .leftJoin(contents, eq(table.contentId, contents.id))
      .leftJoin(categories, eq(contents.categoryId, categories.id))
      .leftJoin(opportunities, eq(table.opportunityId, opportunities.id))
      .where(whereClause)
      .orderBy(desc(table.createdAt))
      .limit(pageSize)
      .offset(offset),
  ]);

  const total = Number(countRows[0]?.total ?? 0);

  const items: SavedEngagementItem[] = [];
  for (const row of rows) {
    if (row.opportunityId && row.opportunitySlug && row.opportunityTitle) {
      items.push({
        id: row.id,
        contentId: row.opportunityId,
        contentType: "opportunity",
        slug: row.opportunitySlug,
        title: row.opportunityTitle,
        summary: row.opportunitySummary ?? "",
        category: null,
        region: null,
        readingTimeMinutes: null,
        opportunityType: row.opportunityType ?? "scholarship",
        providerName: row.opportunityProvider ?? "Verified Provider",
        deadlineType: row.opportunityDeadlineType ?? "fixed",
        deadlineAt: row.opportunityDeadlineAt
          ? row.opportunityDeadlineAt.toISOString()
          : null,
        status: row.opportunityStatus ?? "published",
        savedAt: row.createdAt.toISOString(),
      });
    } else if (row.articleId && row.articleSlug && row.articleTitle) {
      items.push({
        id: row.id,
        contentId: row.articleId,
        contentType: row.contentType as EngagementContentType,
        slug: row.articleSlug,
        title: row.articleTitle,
        summary: row.articleSummary ?? "",
        category: row.categoryName ?? null,
        region: row.articleRegion ?? null,
        readingTimeMinutes: row.articleReadingTime ?? 4,
        opportunityType: null,
        providerName: null,
        deadlineType: null,
        deadlineAt: null,
        status: row.articleStatus ?? "published",
        savedAt: row.createdAt.toISOString(),
      });
    }
  }

  return {
    items,
    pagination: computePaginationMeta(page, pageSize, total),
  };
}

export async function submitContentReport(
  userId: string,
  input: {
    contentType: EngagementContentType;
    contentId: string;
    reason: ReportReason;
    explanation?: string;
  }
): Promise<{
  submitted: true;
  reportId: string;
  message: string;
}> {
  const target = await resolvePublicEngagementTarget(
    input.contentType,
    input.contentId
  );
  const db = getDb();

  const existingPending = await db
    .select({ id: contentReports.id })
    .from(contentReports)
    .where(
      and(
        eq(contentReports.userId, userId),
        eq(contentReports.status, "pending"),
        target.kind === "opportunity"
          ? eq(contentReports.opportunityId, target.id)
          : eq(contentReports.contentId, target.id)
      )
    )
    .limit(1);

  if (existingPending.length > 0) {
    throw new ContentServiceError(
      "CONFLICT",
      "You have already submitted a pending report for this content item."
    );
  }

  const reportId = `rpt_${crypto.randomUUID()}`;
  await db.insert(contentReports).values({
    id: reportId,
    userId,
    contentType: target.contentType,
    contentId: target.kind === "article" ? target.id : null,
    opportunityId: target.kind === "opportunity" ? target.id : null,
    contentSlug: target.slug,
    reason: input.reason,
    explanation: input.explanation ?? null,
    status: "pending",
  });

  return {
    submitted: true,
    reportId,
    message:
      "Thank you. Your report has been recorded for review by the Quill editorial desk.",
  };
}
