import { Article, Opportunity } from "@/types/content";
import {
  ArticleQueryParams,
  NewsQueryParams,
  OpportunityQueryParams,
  SearchQuery,
  SearchResults,
} from "@/types/service";

export interface ContentProvider {
  readonly name: string;
  getArticles(params?: ArticleQueryParams): Promise<Article[]>;
  getArticleBySlug(slug: string): Promise<Article | null>;
  getFeaturedArticle(): Promise<Article | null>;
  getRelatedArticles(article: Article, limit?: number): Promise<Article[]>;
  getNews(params?: NewsQueryParams): Promise<Article[]>;
  getGuides(limit?: number): Promise<Article[]>;
  getOpportunities(params?: OpportunityQueryParams): Promise<Opportunity[]>;
  getOpportunityBySlug(slug: string): Promise<Opportunity | null>;
  search(params: SearchQuery): Promise<SearchResults>;
}
