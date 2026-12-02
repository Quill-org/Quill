import {
  Article,
  ContentPlacement,
  ContentType,
  NewsRegion,
  Opportunity,
  OpportunityStatus,
  OpportunityType,
} from "./content";

export type AsyncStatus = "idle" | "loading" | "success" | "empty" | "error";

export interface ServiceError {
  code: string;
  message: string;
}

export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ServiceError };

export interface AsyncViewState<T> {
  status: AsyncStatus;
  data: T;
  error: ServiceError | null;
}

export interface ArticleQueryParams {
  contentType?: ContentType;
  placement?: ContentPlacement;
  category?: string;
  limit?: number;
}

export interface NewsQueryParams {
  region?: NewsRegion;
  category?: string;
  page?: number;
  limit?: number;
}

export interface OpportunityQueryParams {
  type?: OpportunityType;
  status?: OpportunityStatus;
  includeClosed?: boolean;
  limit?: number;
}

export interface SearchQuery {
  query: string;
  articleLimit?: number;
  opportunityLimit?: number;
}

export interface SearchResults {
  articles: Article[];
  opportunities: Opportunity[];
  totalArticles: number;
  totalOpportunities: number;
}

export interface HomepageData {
  featuredArticle: Article | null;
  latestStories: Article[];
  openOpportunities: Opportunity[];
  newsArticles: Article[];
  guidesArticles: Article[];
}

export interface ArticleDetailData {
  article: Article;
  related: Article[];
}
