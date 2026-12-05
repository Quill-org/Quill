import type {
  Article,
  ArticleQueryParams,
  AuthorSummary,
  CategorySummary,
  Opportunity,
  OpportunityQueryParams,
  PaginatedResult,
  SearchQueryParams,
  SearchResults,
  SiteSettingsMap,
  TagSummary,
} from "@/server/types/domain";

export interface ContentProvider {
  listArticles(params?: ArticleQueryParams): Promise<PaginatedResult<Article>>;
  getArticleBySlug(slug: string): Promise<Article | null>;
  getFeaturedArticle(): Promise<Article | null>;
  getRelatedArticles(article: Article, limit?: number): Promise<Article[]>;

  listOpportunities(
    params?: OpportunityQueryParams
  ): Promise<PaginatedResult<Opportunity>>;
  getOpportunityBySlug(slug: string): Promise<Opportunity | null>;
  getRelatedOpportunities(
    opportunity: Opportunity,
    limit?: number
  ): Promise<Opportunity[]>;

  searchContent(params: SearchQueryParams): Promise<SearchResults>;

  listCategories(): Promise<CategorySummary[]>;
  listTags(): Promise<TagSummary[]>;
  listAuthors(): Promise<AuthorSummary[]>;
  getSiteSettings(): Promise<SiteSettingsMap>;
}
