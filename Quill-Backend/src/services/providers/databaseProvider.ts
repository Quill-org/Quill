import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { getDb } from "@/db";
import {
  authors,
  categories,
  contents,
  contentTags,
  opportunities,
  opportunityTags,
  siteSettings,
  tags,
} from "@/db/schema";
import { isPastDeadline, getDaysUntil } from "@/lib/date";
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
} from "@/types/domain";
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
  contactEmail: "editorial@quill.ng",
};

function computeEffectiveStatus(
  status: OpportunityStatus,
  deadlineType: DeadlineType,
  deadlineAt: Date | null
): Opportunity["effectiveStatus"] {
  if (status === "closed" || status === "archived" || status === "draft" || status === "review") {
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
      effectiveStatus: computeEffectiveStatus(status, deadlineType, row.deadlineAt),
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
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, params.pageSize ?? 24));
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
          pagination: { page, pageSize, total: 0, totalPages: 0 },
        };
      }
      conditions.push(eq(contents.categoryId, cat[0].id));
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

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const rows = await db
      .select()
      .from(contents)
      .where(whereClause)
      .orderBy(desc(contents.publishedAt), desc(contents.createdAt));

    let hydrated = await hydrateArticles(rows);

    if (params.placement) {
      hydrated = hydrated.filter((item) =>
        item.placements.includes(params.placement!)
      );
    }
    if (params.topic) {
      const normalizedTopic = params.topic.toLowerCase();
      hydrated = hydrated.filter(
        (item) =>
          item.topics.some((t) => t.toLowerCase() === normalizedTopic) ||
          item.tags.some((t) => t.slug.toLowerCase() === normalizedTopic)
      );
    }

    const total = hydrated.length;
    const start = (page - 1) * pageSize;
    return {
      items: hydrated.slice(start, start + pageSize),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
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
    const { items } = await this.listArticles({ pageSize: 50 });
    const topicSet = new Set(article.topics.map((t) => t.toLowerCase()));

    const scored = items
      .filter((candidate) => candidate.id !== article.id)
      .map((candidate) => {
        let score = 0;
        if (
          article.category?.id &&
          candidate.category?.id === article.category.id
        ) {
          score += 4;
        }
        if (candidate.contentType === article.contentType) {
          score += 2;
        }
        if (article.region && candidate.region === article.region) {
          score += 2;
        }
        for (const topic of candidate.topics) {
          if (topicSet.has(topic.toLowerCase())) {
            score += 3;
          }
        }
        return { candidate, score };
      })
      .sort((a, b) => b.score - a.score);

    return scored.slice(0, limit).map((item) => item.candidate);
  },

  async listOpportunities(params: OpportunityQueryParams = {}) {
    const db = getDb();
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, params.pageSize ?? 24));

    const conditions = [];
    if (!params.status) {
      conditions.push(inArray(opportunities.status, ["published", "closed", "expired"]));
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
    const rows = await db
      .select()
      .from(opportunities)
      .where(whereClause)
      .orderBy(
        params.sort === "latest"
          ? desc(opportunities.publishedAt)
          : asc(opportunities.deadlineAt),
        desc(opportunities.createdAt)
      );

    let hydrated = await hydrateOpportunities(rows);

    if (params.region && params.region !== "all") {
      const target = params.region.toLowerCase();
      hydrated = hydrated.filter(
        (opp) =>
          opp.eligibleRegions.some((r) => r.toLowerCase() === target) ||
          opp.eligibleCountries.some((c) => c.toLowerCase() === target)
      );
    }

    if (params.availability && params.availability !== "all") {
      if (params.availability === "open") {
        hydrated = hydrated.filter(
          (opp) =>
            opp.effectiveStatus === "open" ||
            opp.effectiveStatus === "closing_soon"
        );
      } else {
        hydrated = hydrated.filter(
          (opp) => opp.effectiveStatus === params.availability
        );
      }
    }

    // Sort active open opportunities ahead of closed/expired unless explicit latest sort
    if (params.sort !== "latest") {
      hydrated.sort((a, b) => {
        const aClosed =
          a.effectiveStatus === "expired" || a.effectiveStatus === "closed";
        const bClosed =
          b.effectiveStatus === "expired" || b.effectiveStatus === "closed";
        if (aClosed !== bClosed) return aClosed ? 1 : -1;
        if (a.deadlineAt && b.deadlineAt) {
          return (
            new Date(a.deadlineAt).getTime() - new Date(b.deadlineAt).getTime()
          );
        }
        if (a.deadlineAt) return -1;
        if (b.deadlineAt) return 1;
        return 0;
      });
    }

    const total = hydrated.length;
    const start = (page - 1) * pageSize;
    return {
      items: hydrated.slice(start, start + pageSize),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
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
