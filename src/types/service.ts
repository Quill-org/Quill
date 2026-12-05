import {
  Article,
  AuthorProfile,
  Category,
  ContentPlacement,
  ContentType,
  NewsRegion,
  Opportunity,
  OpportunityStatus,
  OpportunityType,
  Tag,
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
  region?: string;
  sort?: "deadline" | "latest";
  page?: number;
  limit?: number;
}

export interface SearchQuery {
  query: string;
  type?:
    | "all"
    | "article"
    | "news"
    | "guide"
    | "discover"
    | "scholarship"
    | "grant"
    | "internship"
    | "fellowship";
  category?: string;
  region?: string;
  availability?: "open" | "all";
  limit?: number;
  articleLimit?: number;
  opportunityLimit?: number;
  signal?: AbortSignal;
}

export interface SearchResults {
  articles: Article[];
  opportunities: Opportunity[];
  totalArticles: number;
  totalOpportunities: number;
  totalCount?: number;
  hasMore?: boolean;
}

export type TaxonomyKind = "all" | "categories" | "tags" | "authors";
export type TaxonomySectionScope =
  | "all"
  | "news"
  | "article"
  | "guide"
  | "discover"
  | "opportunity";

export interface TaxonomyQueryParams {
  kind?: TaxonomyKind;
  sectionScope?: TaxonomySectionScope;
  limit?: number;
}

export interface TaxonomyData {
  categories: Category[];
  tags: Tag[];
  authors: AuthorProfile[];
}

export interface ContactSubmissionInput {
  name: string;
  email: string;
  subject: string;
  message: string;
}

export interface ContactSubmissionResult {
  id: string;
  message: string;
  isMockPreview?: boolean;
}

export interface NewsletterSubscriptionInput {
  email: string;
}

export interface NewsletterSubscriptionResult {
  accepted: boolean;
  status: "pending_verification";
  emailDeliveryConfigured: boolean;
  message: string;
  isMockPreview?: boolean;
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

export interface DiscoverData {
  articles: Article[];
  opportunities: Opportunity[];
}
