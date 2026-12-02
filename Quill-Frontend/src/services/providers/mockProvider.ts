import { ALL_ARTICLES } from "@/data/articles";
import { OPPORTUNITIES } from "@/data/opportunities";
import { toIsoDateString } from "@/lib/date";
import { Article, Opportunity } from "@/types/content";
import {
  ArticleDetailData,
  ArticleQueryParams,
  HomepageData,
  NewsQueryParams,
  OpportunityQueryParams,
  SearchQuery,
  SearchResults,
} from "@/types/service";
import { ContentProvider } from "./types";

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
};
