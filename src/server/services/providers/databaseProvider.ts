import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  lte,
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
  opportunities,
  opportunityTags,
  siteSettings,
  tags,
} from "@/server/db/schema";
import { getDaysUntil, isPastDeadline } from "@/server/lib/date";
import {
  computePaginationMeta,
  getClosingSoonCutoff,
  normalizePagination,
} from "@/server/lib/query-helpers";
import type {
  Article,
  ArticleQueryParams,
  AuthorSummary,
  CategorySummary,
  ContentPlacement,
  ContentStatus,
  ContentType,
  DeadlineType,
  FundingType,
  Opportunity,
  OpportunityQueryParams,
  OpportunityStatus,
  OpportunityType,
  SearchQueryParams,
  SearchResults,
  SiteSettingsMap,
  TagSummary,
  VerificationStatus,
  WorkMode,
} from "@/server/types/domain";
import type { ContentProvider } from "./types";

const DEFAULT_SETTINGS: SiteSettingsMap = {
  siteName: "Quill",
  tagline: "Information that moves you forward.",
  heroHeadline:
    "Verified opportunities, clear reporting, and practical guides in one calm destination.",
  heroSubheadline:
    "Discover scholarships, grants, internships, fellowships, and editorial reporting curated for students, founders, researchers, and professionals.",
  announcementText:
    "Every opportunity listing on Quill is verified against its official source with visible deadline tracking.",
  announcementHref: "/opportunities",
  contactEmail: "quillorganisation@gmail.com",
};

function computeEffectiveStatus(
  status: OpportunityStatus,
  deadlineType: DeadlineType,
  deadlineAt: Date | null
): Opportunity["effectiveStatus"] {
  if (
    status === "closed" ||
    status === "archived" ||
    status === "draft" ||
    status === "review"
  ) {
    return status;
  }
  if (status === "expired") {
    return "expired";
  }
  if (deadlineType === "fixed" && deadlineAt) {
    if (isPastDeadline(deadlineAt)) {
      return "expired";
    }
    const days = getDaysUntil(deadlineAt);
    if (days !== null && days <= 10) {
      return "closing_soon";
    }
  }
  return "open";
}

async function hydrateArticles(
  rows: (typeof contents.$inferSelect)[]
): Promise<Article[]> {
  if (rows.length === 0) return [];
  const db = getDb();

  const categoryIds = Array.from(
    new Set(rows.map((r) => r.categoryId).filter((id): id is string => Boolean(id)))
  );
  const authorIds = Array.from(
    new Set(rows.map((r) => r.authorId).filter((id): id is string => Boolean(id)))
  );
  const contentIds = rows.map((r) => r.id);

  const [catRows, authRows, ctRows] = await Promise.all([
    categoryIds.length > 0
      ? db.select().from(categories).where(inArray(categories.id, categoryIds))
      : Promise.resolve([]),
    authorIds.length > 0
      ? db.select().from(authors).where(inArray(authors.id, authorIds))
      : Promise.resolve([]),
    db
      .select({
        contentId: contentTags.contentId,
        tag: tags,
      })
      .from(contentTags)
      .innerJoin(tags, eq(contentTags.tagId, tags.id))
      .where(inArray(contentTags.contentId, contentIds)),
  ]);

  const catMap = new Map<string, CategorySummary>(
    catRows.map((c) => [
      c.id,
      {
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description,
        sectionScope: c.sectionScope,
      },
    ])
  );
  const authMap = new Map<string, AuthorSummary>(
    authRows.map((a) => [
      a.id,
      {
        id: a.id,
        name: a.name,
        slug: a.slug,
        roleTitle: a.roleTitle,
        bio: a.bio,
        avatarUrl: a.avatarUrl,
      },
    ])
  );
  const tagMap = new Map<string, TagSummary[]>();
  for (const row of ctRows) {
    const list = tagMap.get(row.contentId) ?? [];
    list.push({ id: row.tag.id, name: row.tag.name, slug: row.tag.slug });
    tagMap.set(row.contentId, list);
  }

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    contentType: row.contentType as ContentType,
    title: row.title,
    summary: row.summary,
    bodyMarkdown: row.bodyMarkdown,
    coverImageUrl: row.coverImageUrl,
    coverImageAlt: row.coverImageAlt,
    category: row.categoryId ? catMap.get(row.categoryId) ?? null : null,
    author: row.authorId ? authMap.get(row.authorId) ?? null : null,
    topics: Array.isArray(row.topics) ? row.topics : [],
    tags: tagMap.get(row.id) ?? [],
    region: row.region,
    sourceName: row.sourceName,
    sourceUrl: row.sourceUrl,
    sources: Array.isArray(row.sources) ? row.sources : [],
    placements: (Array.isArray(row.placements)
      ? row.placements
      : []) as ContentPlacement[],
    readingTimeMinutes: row.readingTimeMinutes,
    status: row.status as ContentStatus,
    publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    scheduledFor: row.scheduledFor ? row.scheduledFor.toISOString() : null,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

async function hydrateOpportunities(
  rows: (typeof opportunities.$inferSelect)[]
): Promise<Opportunity[]> {
  if (rows.length === 0) return [];
  const db = getDb();
  const oppIds = rows.map((r) => r.id);

  const otRows = await db
    .select({
      opportunityId: opportunityTags.opportunityId,
      tag: tags,
    })
    .from(opportunityTags)
    .innerJoin(tags, eq(opportunityTags.tagId, tags.id))
    .where(inArray(opportunityTags.opportunityId, oppIds));

  const tagMap = new Map<string, TagSummary[]>();
  for (const row of otRows) {
    const list = tagMap.get(row.opportunityId) ?? [];
    list.push({ id: row.tag.id, name: row.tag.name, slug: row.tag.slug });
    tagMap.set(row.opportunityId, list);
  }

  return rows.map((row) => {
    const status = row.status as OpportunityStatus;
    const deadlineType = row.deadlineType as DeadlineType;
    return {
      id: row.id,
      slug: row.slug,
      opportunityType: row.opportunityType as OpportunityType,
      title: row.title,
      providerName: row.providerName,
      summary: row.summary,
      descriptionMarkdown: row.descriptionMarkdown,
      eligibilityMarkdown: row.eligibilityMarkdown,
      requirementsMarkdown: row.requirementsMarkdown,
      benefitsMarkdown: row.benefitsMarkdown,
      eligibleCountries: Array.isArray(row.eligibleCountries)
        ? row.eligibleCountries
        : [],
      eligibleRegions: Array.isArray(row.eligibleRegions)
        ? row.eligibleRegions
        : [],
      disciplines: Array.isArray(row.disciplines) ? row.disciplines : [],
      degreeLevel: row.degreeLevel,
      fundingType: (row.fundingType as FundingType) ?? null,
      fundingAmount: row.fundingAmount,
      workMode: (row.workMode as WorkMode) ?? null,
      duration: row.duration,
      location: row.location,
      skills: Array.isArray(row.skills) ? row.skills : [],
      deadlineType,
      deadlineAt: row.deadlineAt ? row.deadlineAt.toISOString() : null,
      sourceUrl: row.sourceUrl,
      applicationUrl: row.applicationUrl,
      verificationStatus: row.verificationStatus as VerificationStatus,
      verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
      status,
      effectiveStatus: computeEffectiveStatus(
        status,
        deadlineType,
        row.deadlineAt
      ),
      isFeatured: row.isFeatured,
      tags: tagMap.get(row.id) ?? [],
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export const databaseProvider: ContentProvider = {
  async listArticles(params: ArticleQueryParams = {}) {
    const db = getDb();
    const { page, pageSize, offset } = normalizePagination(
      params.page,
      params.pageSize
    );
    const now = new Date();

    const conditions = [];
    if (!params.status || params.status === "published") {
      conditions.push(eq(contents.status, "published"));
      conditions.push(
        or(isNull(contents.publishedAt), lte(contents.publishedAt, now))
      );
    } else if (params.status !== "all") {
      conditions.push(eq(contents.status, params.status));
    }

    if (params.contentType) {
      conditions.push(eq(contents.contentType, params.contentType));
    }
    if (params.region && params.region !== "all") {
      conditions.push(ilike(contents.region, params.region));
    }
    if (params.categorySlug) {
      const cat = await db
        .select({ id: categories.id })
        .from(categories)
        .where(eq(categories.slug, params.categorySlug))
        .limit(1);
      if (cat.length === 0) {
        return {
          items: [],
          pagination: computePaginationMeta(page, pageSize, 0),
        };
      }
      conditions.push(eq(contents.categoryId, cat[0].id));
    }
    if (params.placement) {
      const placementJson = JSON.stringify([params.placement]);
      conditions.push(sql`${contents.placements} @> ${placementJson}::jsonb`);
    }
    if (params.topic) {
      const normalizedTopic = params.topic.toLowerCase();
      const matchingTagContentIds = db
        .select({ contentId: contentTags.contentId })
        .from(contentTags)
        .innerJoin(tags, eq(contentTags.tagId, tags.id))
        .where(ilike(tags.slug, normalizedTopic));

      conditions.push(
        or(
          sql`EXISTS (SELECT 1 FROM jsonb_array_elements_text(${contents.topics}) AS t WHERE lower(t) = ${normalizedTopic})`,
          inArray(contents.id, matchingTagContentIds)
        )
      );
    }
    if (params.query?.trim()) {
      const q = `%${params.query.trim()}%`;
      conditions.push(
        or(
          ilike(contents.title, q),
          ilike(contents.summary, q),
          ilike(contents.bodyMarkdown, q),
          sql`${contents.topics}::text ILIKE ${q}`
        )
      );
    }

    const orderByClauses =
      params.sort === "oldest"
        ? [
            sql`${contents.publishedAt} ASC NULLS LAST`,
            asc(contents.createdAt),
          ]
        : [
            sql`${contents.publishedAt} DESC NULLS LAST`,
            desc(contents.createdAt),
          ];

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const [countRows, rows] = await Promise.all([
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(contents)
        .where(whereClause),
      db
        .select()
        .from(contents)
        .where(whereClause)
        .orderBy(...orderByClauses)
        .limit(pageSize)
        .offset(offset),
    ]);

    const total = countRows[0]?.total ?? 0;
    const hydrated = await hydrateArticles(rows);

    return {
      items: hydrated,
      pagination: computePaginationMeta(page, pageSize, total),
    };
  },

  async getArticleBySlug(slug: string) {
    const db = getDb();
    const now = new Date();
    const rows = await db
      .select()
      .from(contents)
      .where(
        and(
          eq(contents.slug, slug),
          eq(contents.status, "published"),
          or(isNull(contents.publishedAt), lte(contents.publishedAt, now))
        )
      )
      .limit(1);

    if (rows.length === 0) return null;
    const hydrated = await hydrateArticles(rows);
    return hydrated[0] ?? null;
  },

  async getFeaturedArticle() {
    const result = await this.listArticles({
      placement: "hero",
      pageSize: 1,
    });
    if (result.items.length > 0) return result.items[0];
    const fallback = await this.listArticles({ pageSize: 1 });
    return fallback.items[0] ?? null;
  },

  async getRelatedArticles(article: Article, limit = 3) {
    const db = getDb();
    const now = new Date();
    const safeLimit = Math.max(1, Math.min(12, limit));

    const candidates = await db
      .select({
        id: contents.id,
        contentType: contents.contentType,
        categoryId: contents.categoryId,
        region: contents.region,
        topics: contents.topics,
      })
      .from(contents)
      .where(
        and(
          ne(contents.id, article.id),
          eq(contents.status, "published"),
          or(isNull(contents.publishedAt), lte(contents.publishedAt, now))
        )
      )
      .orderBy(
        sql`${contents.publishedAt} DESC NULLS LAST`,
        desc(contents.createdAt)
      )
      .limit(30);

    if (candidates.length === 0) return [];

    const topicSet = new Set(article.topics.map((t) => t.toLowerCase()));
    const rankedIds = candidates
      .map((candidate) => {
        let score = 0;
        if (article.category?.id && candidate.categoryId === article.category.id) {
          score += 4;
        }
        if (candidate.contentType === article.contentType) {
          score += 2;
        }
        if (article.region && candidate.region === article.region) {
          score += 2;
        }
        const candidateTopics = Array.isArray(candidate.topics)
          ? candidate.topics
          : [];
        for (const topic of candidateTopics) {
          if (topicSet.has(topic.toLowerCase())) {
            score += 3;
          }
        }
        return { id: candidate.id, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, safeLimit)
      .map((entry) => entry.id);

    if (rankedIds.length === 0) return [];

    const fullRows = await db
      .select()
      .from(contents)
      .where(inArray(contents.id, rankedIds));

    const hydrated = await hydrateArticles(fullRows);
    const orderMap = new Map(rankedIds.map((id, idx) => [id, idx]));
    hydrated.sort(
      (a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0)
    );
    return hydrated;
  },

  async listOpportunities(params: OpportunityQueryParams = {}) {
    const db = getDb();
    const { page, pageSize, offset } = normalizePagination(
      params.page,
      params.pageSize
    );
    const now = new Date();
    const closingSoonCutoff = getClosingSoonCutoff(now);

    const conditions = [];
    if (!params.status) {
      conditions.push(
        inArray(opportunities.status, ["published", "closed", "expired"])
      );
    } else if (params.status !== "all") {
      conditions.push(eq(opportunities.status, params.status));
    }

    if (params.opportunityType) {
      conditions.push(eq(opportunities.opportunityType, params.opportunityType));
    }
    if (params.fundingType) {
      conditions.push(eq(opportunities.fundingType, params.fundingType));
    }
    if (params.workMode) {
      conditions.push(eq(opportunities.workMode, params.workMode));
    }
    if (params.featured) {
      conditions.push(eq(opportunities.isFeatured, true));
    }
    if (params.region && params.region !== "all") {
      const target = params.region.toLowerCase();
      conditions.push(
        or(
          sql`EXISTS (SELECT 1 FROM jsonb_array_elements_text(${opportunities.eligibleRegions}) AS r WHERE lower(r) = ${target})`,
          sql`EXISTS (SELECT 1 FROM jsonb_array_elements_text(${opportunities.eligibleCountries}) AS c WHERE lower(c) = ${target})`
        )
      );
    }
    if (params.availability && params.availability !== "all") {
      if (params.availability === "open") {
        conditions.push(eq(opportunities.status, "published"));
        conditions.push(
          or(
            ne(opportunities.deadlineType, "fixed"),
            isNull(opportunities.deadlineAt),
            sql`${opportunities.deadlineAt} >= ${now}`
          )
        );
      } else if (params.availability === "closing_soon") {
        conditions.push(eq(opportunities.status, "published"));
        conditions.push(eq(opportunities.deadlineType, "fixed"));
        conditions.push(sql`${opportunities.deadlineAt} >= ${now}`);
        conditions.push(sql`${opportunities.deadlineAt} <= ${closingSoonCutoff}`);
      } else if (params.availability === "expired") {
        conditions.push(
          or(
            eq(opportunities.status, "expired"),
            and(
              eq(opportunities.status, "published"),
              eq(opportunities.deadlineType, "fixed"),
              sql`${opportunities.deadlineAt} < ${now}`
            )
          )
        );
      }
    }
    if (params.query?.trim()) {
      const q = `%${params.query.trim()}%`;
      conditions.push(
        or(
          ilike(opportunities.title, q),
          ilike(opportunities.providerName, q),
          ilike(opportunities.summary, q),
          ilike(opportunities.location, q),
          sql`${opportunities.disciplines}::text ILIKE ${q}`
        )
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const orderByClauses =
      params.sort === "latest"
        ? [
            sql`${opportunities.publishedAt} DESC NULLS LAST`,
            desc(opportunities.createdAt),
          ]
        : [
            sql`CASE WHEN ${opportunities.status} IN ('closed', 'expired') OR (${opportunities.deadlineType} = 'fixed' AND ${opportunities.deadlineAt} IS NOT NULL AND ${opportunities.deadlineAt} < ${now}) THEN 1 ELSE 0 END ASC`,
            sql`${opportunities.deadlineAt} ASC NULLS LAST`,
            desc(opportunities.createdAt),
          ];

    const [countRows, rows] = await Promise.all([
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(opportunities)
        .where(whereClause),
      db
        .select()
        .from(opportunities)
        .where(whereClause)
        .orderBy(...orderByClauses)
        .limit(pageSize)
        .offset(offset),
    ]);

    const total = countRows[0]?.total ?? 0;
    const hydrated = await hydrateOpportunities(rows);

    return {
      items: hydrated,
      pagination: computePaginationMeta(page, pageSize, total),
    };
  },

  async getOpportunityBySlug(slug: string) {
    const db = getDb();
    const rows = await db
      .select()
      .from(opportunities)
      .where(
        and(
          eq(opportunities.slug, slug),
          inArray(opportunities.status, ["published", "closed", "expired"])
        )
      )
      .limit(1);

    if (rows.length === 0) return null;
    const hydrated = await hydrateOpportunities(rows);
    return hydrated[0] ?? null;
  },

  async getRelatedOpportunities(opportunity: Opportunity, limit = 3) {
    const db = getDb();
    const now = new Date();
    const safeLimit = Math.max(1, Math.min(12, limit));

    const candidates = await db
      .select({
        id: opportunities.id,
        opportunityType: opportunities.opportunityType,
        fundingType: opportunities.fundingType,
        workMode: opportunities.workMode,
        eligibleRegions: opportunities.eligibleRegions,
        disciplines: opportunities.disciplines,
      })
      .from(opportunities)
      .where(
        and(
          ne(opportunities.id, opportunity.id),
          eq(opportunities.status, "published"),
          or(
            ne(opportunities.deadlineType, "fixed"),
            isNull(opportunities.deadlineAt),
            sql`${opportunities.deadlineAt} >= ${now}`
          )
        )
      )
      .orderBy(
        sql`${opportunities.deadlineAt} ASC NULLS LAST`,
        desc(opportunities.createdAt)
      )
      .limit(30);

    if (candidates.length === 0) return [];

    const regionSet = new Set(
      opportunity.eligibleRegions.map((item) => item.toLowerCase())
    );
    const disciplineSet = new Set(
      opportunity.disciplines.map((item) => item.toLowerCase())
    );

    const rankedIds = candidates
      .map((candidate) => {
        let score = 0;
        if (candidate.opportunityType === opportunity.opportunityType) {
          score += 4;
        }
        if (
          opportunity.fundingType &&
          candidate.fundingType === opportunity.fundingType
        ) {
          score += 2;
        }
        if (opportunity.workMode && candidate.workMode === opportunity.workMode) {
          score += 1;
        }
        const candidateRegions = Array.isArray(candidate.eligibleRegions)
          ? candidate.eligibleRegions
          : [];
        for (const region of candidateRegions) {
          if (regionSet.has(region.toLowerCase())) {
            score += 2;
          }
        }
        const candidateDisciplines = Array.isArray(candidate.disciplines)
          ? candidate.disciplines
          : [];
        for (const discipline of candidateDisciplines) {
          if (disciplineSet.has(discipline.toLowerCase())) {
            score += 3;
          }
        }
        return { id: candidate.id, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, safeLimit)
      .map((entry) => entry.id);

    if (rankedIds.length === 0) return [];

    const fullRows = await db
      .select()
      .from(opportunities)
      .where(inArray(opportunities.id, rankedIds));

    const hydrated = await hydrateOpportunities(fullRows);
    const orderMap = new Map(rankedIds.map((id, idx) => [id, idx]));
    hydrated.sort(
      (a, b) => (orderMap.get(a.id) ?? 0) - (orderMap.get(b.id) ?? 0)
    );
    return hydrated;
  },

  async searchContent(params: SearchQueryParams): Promise<SearchResults> {
    const query = params.query.trim();
    const limit = Math.min(24, Math.max(1, params.limit ?? 10));

    if (!query) {
      return { query: "", articles: [], opportunities: [], totalCount: 0 };
    }

    const typeFilter = params.contentType ?? "all";
    const isContentFilter =
      typeFilter === "all" ||
      typeFilter === "article" ||
      typeFilter === "news" ||
      typeFilter === "guide" ||
      typeFilter === "discover";
    const isOppFilter =
      typeFilter === "all" ||
      typeFilter === "scholarship" ||
      typeFilter === "grant" ||
      typeFilter === "internship" ||
      typeFilter === "fellowship";

    const [articlesRes, oppsRes] = await Promise.all([
      isContentFilter
        ? this.listArticles({
            query,
            contentType:
              typeFilter !== "all" ? (typeFilter as ContentType) : undefined,
            categorySlug: params.category,
            region: params.region,
            pageSize: limit,
          })
        : Promise.resolve({
            items: [],
            pagination: { page: 1, pageSize: limit, total: 0, totalPages: 0 },
          }),
      isOppFilter
        ? this.listOpportunities({
            query,
            opportunityType:
              typeFilter !== "all"
                ? (typeFilter as OpportunityType)
                : undefined,
            region: params.region,
            availability: params.availability ?? "all",
            pageSize: limit,
          })
        : Promise.resolve({
            items: [],
            pagination: { page: 1, pageSize: limit, total: 0, totalPages: 0 },
          }),
    ]);

    return {
      query,
      articles: articlesRes.items,
      opportunities: oppsRes.items,
      totalCount: articlesRes.pagination.total + oppsRes.pagination.total,
    };
  },

  async listCategories() {
    const db = getDb();
    const rows = await db
      .select()
      .from(categories)
      .orderBy(asc(categories.name));
    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      sectionScope: c.sectionScope,
    }));
  },

  async listTags() {
    const db = getDb();
    const rows = await db.select().from(tags).orderBy(asc(tags.name));
    return rows.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
    }));
  },

  async listAuthors() {
    const db = getDb();
    const rows = await db.select().from(authors).orderBy(asc(authors.name));
    return rows.map((a) => ({
      id: a.id,
      name: a.name,
      slug: a.slug,
      roleTitle: a.roleTitle,
      bio: a.bio,
      avatarUrl: a.avatarUrl,
    }));
  },

  async getSiteSettings(): Promise<SiteSettingsMap> {
    const db = getDb();
    const rows = await db
      .select()
      .from(siteSettings)
      .where(eq(siteSettings.key, "general"))
      .limit(1);

    if (rows.length === 0) return DEFAULT_SETTINGS;
    return {
      ...DEFAULT_SETTINGS,
      ...(rows[0].value as Partial<SiteSettingsMap>),
    };
  },
};
