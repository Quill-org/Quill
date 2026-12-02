import { Article, Category, Opportunity, Tag } from "@/types/content";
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

export interface ContentProvider {
  readonly name: string;
  getHomepageData(): Promise<HomepageData>;
  getDiscoverData(): Promise<DiscoverData>;
  getArticles(params?: ArticleQueryParams): Promise<Article[]>;
  getArticleBySlug(slug: string): Promise<Article | null>;
  getArticleWithRelated(slug: string): Promise<ArticleDetailData | null>;
  getFeaturedArticle(): Promise<Article | null>;
  getRelatedArticles(article: Article, limit?: number): Promise<Article[]>;
  getNews(params?: NewsQueryParams): Promise<Article[]>;
  getGuides(limit?: number): Promise<Article[]>;
  getOpportunities(params?: OpportunityQueryParams): Promise<Opportunity[]>;
  getOpportunityBySlug(slug: string): Promise<Opportunity | null>;
  search(params: SearchQuery): Promise<SearchResults>;
  getCategories(sectionScope?: TaxonomySectionScope): Promise<Category[]>;
  getTags(): Promise<Tag[]>;
  getTaxonomy(params?: Omit<TaxonomyQueryParams, "kind">): Promise<TaxonomyData>;
  submitContactMessage(
    payload: ContactSubmissionInput
  ): Promise<ContactSubmissionResult>;
  subscribeNewsletter(
    payload: NewsletterSubscriptionInput
  ): Promise<NewsletterSubscriptionResult>;
}
