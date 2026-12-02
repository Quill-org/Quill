import { ALL_ARTICLES } from "@/data/articles";
import { OPPORTUNITIES } from "@/data/opportunities";
import {
  validateContactInput,
  validateNewsletterInput,
} from "@/lib/api/contact-newsletter";
import { toIsoDateString } from "@/lib/date";
import { ContentServiceError } from "@/services/errors";
import {
  Article,
  AuthorProfile,
  Category,
  Opportunity,
  Tag,
} from "@/types/content";
import {
  ArticleDetailData,
  ArticleQueryParams,
  ContactSubmissionInput,
  ContactSubmissionResult,
  DiscoverData,
  HomepageData,
  NewsQueryParams,
  NewsletterSubscriptionInput,
  NewsletterSubscriptionResult,
  OpportunityQueryParams,
  SearchQuery,
  SearchResults,
  TaxonomyData,
  TaxonomyQueryParams,
  TaxonomySectionScope,
} from "@/types/service";
import { ContentProvider } from "./types";

function slugifyLabel(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function getPublishedTimestamp(dateLabel: string): number {
  const iso = toIsoDateString(dateLabel);
  if (!iso) return 0;
  const parsed = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export const mockContentProvider: ContentProvider = {
  name: "mock",

  async getHomepageData(): Promise<HomepageData> {
    const [
      featuredArticle,
      latestStories,
      openOpportunities,
      newsArticles,
      guidesArticles,
    ] = await Promise.all([
      this.getFeaturedArticle(),
      this.getArticles({ placement: "latest" }),
      this.getOpportunities({ includeClosed: false }),
      this.getNews(),
      this.getGuides(),
    ]);

    return {
      featuredArticle,
      latestStories,
      openOpportunities,
      newsArticles,
      guidesArticles,
    };
  },

  async getDiscoverData(): Promise<DiscoverData> {
    const [articles, opportunities] = await Promise.all([
      this.getArticles(),
      this.getOpportunities({ includeClosed: false }),
    ]);

    return {
      articles,
      opportunities,
    };
  },

  async getArticles(params?: ArticleQueryParams): Promise<Article[]> {
    let items = ALL_ARTICLES;

    if (params?.contentType) {
      items = items.filter(
        (article) => article.contentType === params.contentType
      );
    }

    if (params?.placement) {
      const targetPlacement = params.placement;
      items = items.filter((article) =>
        article.placements.includes(targetPlacement)
      );
    }

    if (params?.category) {
      const normalizedCategory = params.category.toLowerCase();
      items = items.filter(
        (article) => article.category.toLowerCase() === normalizedCategory
      );
    }

    if (typeof params?.limit === "number") {
      items = items.slice(0, params.limit);
    }

    return items;
  },

  async getArticleBySlug(slug: string): Promise<Article | null> {
    return ALL_ARTICLES.find((article) => article.slug === slug) ?? null;
  },

  async getArticleWithRelated(slug: string): Promise<ArticleDetailData | null> {
    const article = await this.getArticleBySlug(slug);
    if (!article) return null;
    const related = await this.getRelatedArticles(article, 3);
    return { article, related };
  },

  async getFeaturedArticle(): Promise<Article | null> {
    return (
      ALL_ARTICLES.find((article) => article.placements.includes("hero")) ??
      ALL_ARTICLES.find((article) => article.contentType === "article") ??
      ALL_ARTICLES[0] ??
      null
    );
  },

  async getRelatedArticles(
    currentArticle: Article,
    limit = 3
  ): Promise<Article[]> {
    const currentTopics = new Set(
      currentArticle.topics.map((topic) => topic.toLowerCase())
    );
    const currentCategory = currentArticle.category.toLowerCase();

    const seenSlugs = new Set<string>([currentArticle.slug]);
    const candidates: Array<{
      article: Article;
      score: number;
      publishedTimestamp: number;
    }> = [];

    for (const candidate of ALL_ARTICLES) {
      if (seenSlugs.has(candidate.slug)) continue;
      seenSlugs.add(candidate.slug);

      let score = 0;
      if (candidate.category.toLowerCase() === currentCategory) {
        score += 5;
      }

      for (const topic of candidate.topics) {
        if (currentTopics.has(topic.toLowerCase())) {
          score += 3;
        }
      }

      if (candidate.contentType === currentArticle.contentType) {
        score += 2;
      }

      if (currentArticle.region && candidate.region === currentArticle.region) {
        score += 2;
      }

      candidates.push({
        article: candidate,
        score,
        publishedTimestamp: getPublishedTimestamp(candidate.publishedAt),
      });
    }

    candidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.publishedTimestamp - a.publishedTimestamp;
    });

    return candidates.slice(0, limit).map((entry) => entry.article);
  },

  async getNews(params?: NewsQueryParams): Promise<Article[]> {
    let items = ALL_ARTICLES.filter(
      (article) => article.contentType === "news"
    );

    if (params?.region) {
      items = items.filter((article) => article.region === params.region);
    }

    if (params?.category) {
      const normalizedCategory = params.category.toLowerCase();
      items = items.filter(
        (article) => article.category.toLowerCase() === normalizedCategory
      );
    }

    if (typeof params?.limit === "number") {
      items = items.slice(0, params.limit);
    }

    return items;
  },

  async getGuides(limit?: number): Promise<Article[]> {
    const items = ALL_ARTICLES.filter(
      (article) => article.contentType === "guide"
    );
    return typeof limit === "number" ? items.slice(0, limit) : items;
  },

  async getOpportunities(
    params?: OpportunityQueryParams
  ): Promise<Opportunity[]> {
    let items = OPPORTUNITIES;

    if (!params?.includeClosed && !params?.status) {
      items = items.filter((item) => item.status !== "closed");
    }

    if (params?.status) {
      items = items.filter((item) => item.status === params.status);
    }

    if (params?.type) {
      items = items.filter((item) => item.type === params.type);
    }

    if (typeof params?.limit === "number") {
      items = items.slice(0, params.limit);
    }

    return items;
  },

  async getOpportunityBySlug(slug: string): Promise<Opportunity | null> {
    return OPPORTUNITIES.find((item) => item.slug === slug) ?? null;
  },

  async search({
    query,
    articleLimit = 5,
    opportunityLimit = 4,
  }: SearchQuery): Promise<SearchResults> {
    const normalized = query.trim().toLowerCase();

    if (!normalized) {
      return {
        articles: ALL_ARTICLES.slice(0, 4),
        opportunities: OPPORTUNITIES.slice(0, 2),
        totalArticles: ALL_ARTICLES.length,
        totalOpportunities: OPPORTUNITIES.length,
      };
    }

    const matchedArticles = ALL_ARTICLES.filter(
      (article) =>
        article.title.toLowerCase().includes(normalized) ||
        article.excerpt.toLowerCase().includes(normalized) ||
        article.category.toLowerCase().includes(normalized) ||
        (article.series &&
          article.series.toLowerCase().includes(normalized)) ||
        (article.editorialFormat &&
          article.editorialFormat.toLowerCase().includes(normalized)) ||
        article.topics.some((topic) =>
          topic.toLowerCase().includes(normalized)
        ) ||
        (article.region && article.region.toLowerCase().includes(normalized))
    );

    const matchedOpportunities = OPPORTUNITIES.filter(
      (opp) =>
        opp.title.toLowerCase().includes(normalized) ||
        opp.organization.toLowerCase().includes(normalized) ||
        opp.type.toLowerCase().includes(normalized) ||
        opp.summary.toLowerCase().includes(normalized)
    );

    return {
      articles: matchedArticles.slice(0, articleLimit),
      opportunities: matchedOpportunities.slice(0, opportunityLimit),
      totalArticles: matchedArticles.length,
      totalOpportunities: matchedOpportunities.length,
    };
  },

  async getCategories(
    sectionScope?: TaxonomySectionScope
  ): Promise<Category[]> {
    const bySlug = new Map<string, Category>();
    for (const article of ALL_ARTICLES) {
      const slug = slugifyLabel(article.category);
      if (!slug || bySlug.has(slug)) continue;
      const scope =
        article.contentType === "news" || article.contentType === "guide"
          ? article.contentType
          : "all";
      bySlug.set(slug, {
        id: `cat_${slug}`,
        name: article.category,
        slug,
        description: null,
        sectionScope: scope,
      });
    }

    const list = Array.from(bySlug.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    if (!sectionScope || sectionScope === "all") {
      return list;
    }
    return list.filter(
      (cat) => cat.sectionScope === sectionScope || cat.sectionScope === "all"
    );
  },

  async getTags(): Promise<Tag[]> {
    const bySlug = new Map<string, Tag>();
    for (const article of ALL_ARTICLES) {
      for (const topic of article.topics) {
        const slug = slugifyLabel(topic);
        if (!slug || bySlug.has(slug)) continue;
        bySlug.set(slug, {
          id: `tag_${slug}`,
          name: topic,
          slug,
        });
      }
    }
    return Array.from(bySlug.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
  },

  async getTaxonomy(
    params?: Omit<TaxonomyQueryParams, "kind">
  ): Promise<TaxonomyData> {
    const [categories, tags] = await Promise.all([
      this.getCategories(params?.sectionScope),
      this.getTags(),
    ]);

    const authorsBySlug = new Map<string, AuthorProfile>();
    for (const article of ALL_ARTICLES) {
      const slug = slugifyLabel(article.author.name);
      if (!slug || authorsBySlug.has(slug)) continue;
      authorsBySlug.set(slug, {
        id: `aut_${slug}`,
        name: article.author.name,
        slug,
        roleTitle: article.author.role,
        bio: null,
        avatarUrl: null,
      });
    }
    const authors = Array.from(authorsBySlug.values()).sort((a, b) =>
      a.name.localeCompare(b.name)
    );
    const limit =
      typeof params?.limit === "number" && params.limit > 0
        ? params.limit
        : 100;

    return {
      categories: categories.slice(0, limit),
      tags: tags.slice(0, limit),
      authors: authors.slice(0, limit),
    };
  },

  async submitContactMessage(
    payload: ContactSubmissionInput
  ): Promise<ContactSubmissionResult> {
    const check = validateContactInput(payload);
    if (!check.valid || !check.data) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        check.message || "Please check all contact form fields."
      );
    }

    return {
      id: "mock_contact_preview",
      message:
        "Preview mode: message validated locally. Connect Quill Backend API (NEXT_PUBLIC_QUILL_DATA_SOURCE=api) to deliver inquiries to the editorial desk.",
      isMockPreview: true,
    };
  },

  async subscribeNewsletter(
    payload: NewsletterSubscriptionInput
  ): Promise<NewsletterSubscriptionResult> {
    const check = validateNewsletterInput(payload);
    if (!check.valid || !check.data) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        check.message || "Enter a valid email address."
      );
    }

    return {
      accepted: true,
      status: "pending_verification",
      emailDeliveryConfigured: false,
      message:
        "Preview mode: subscription validated locally. Connect Quill Backend API (NEXT_PUBLIC_QUILL_DATA_SOURCE=api) to register subscriptions.",
      isMockPreview: true,
    };
  },
};
