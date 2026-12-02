export type ContentType = "article" | "news" | "guide" | "discover";

export const CONTENT_WORKFLOW_STATUSES = [
  "draft",
  "submitted",
  "in_review",
  "revision_requested",
  "approved",
  "published",
  "archived",
] as const;

export type ContentWorkflowStatus = (typeof CONTENT_WORKFLOW_STATUSES)[number];

export type ContentStatus = ContentWorkflowStatus | "review";

export type ContentPlacement =
  | "hero"
  | "featured"
  | "trending"
  | "homepage_news"
  | "homepage_guides";

export type OpportunityType =
  | "scholarship"
  | "grant"
  | "internship"
  | "fellowship";

export type OpportunityStatus =
  | "draft"
  | "review"
  | "published"
  | "closed"
  | "expired"
  | "archived";

export type VerificationStatus =
  | "unverified"
  | "reviewed"
  | "verified"
  | "needs_recheck";

export type DeadlineType = "fixed" | "rolling" | "ongoing";

export type FundingType =
  | "fully_funded"
  | "partial"
  | "stipend"
  | "paid"
  | "unpaid"
  | "grant"
  | "varies";

export type WorkMode = "remote" | "onsite" | "hybrid";

export interface AuthorSummary {
  id: string;
  name: string;
  slug: string;
  roleTitle: string | null;
  bio: string | null;
  avatarUrl: string | null;
}

export interface CategorySummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sectionScope: string;
}

export interface TagSummary {
  id: string;
  name: string;
  slug: string;
}

export interface ArticleSource {
  label: string;
  url: string;
  keyword?: string;
}

export interface Article {
  id: string;
  slug: string;
  contentType: ContentType;
  title: string;
  summary: string;
  bodyMarkdown: string;
  coverImageUrl: string | null;
  coverImageAlt: string | null;
  category: CategorySummary | null;
  author: AuthorSummary | null;
  topics: string[];
  tags: TagSummary[];
  region: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  sources: ArticleSource[];
  placements: ContentPlacement[];
  readingTimeMinutes: number;
  status: ContentStatus;
  publishedAt: string | null;
  scheduledFor: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Opportunity {
  id: string;
  slug: string;
  opportunityType: OpportunityType;
  title: string;
  providerName: string;
  summary: string;
  descriptionMarkdown: string;
  eligibilityMarkdown: string | null;
  requirementsMarkdown: string | null;
  benefitsMarkdown: string | null;
  eligibleCountries: string[];
  eligibleRegions: string[];
  disciplines: string[];
  degreeLevel: string | null;
  fundingType: FundingType | null;
  fundingAmount: string | null;
  workMode: WorkMode | null;
  duration: string | null;
  location: string | null;
  skills: string[];
  deadlineType: DeadlineType;
  deadlineAt: string | null;
  sourceUrl: string;
  applicationUrl: string;
  verificationStatus: VerificationStatus;
  verifiedAt: string | null;
  status: OpportunityStatus;
  effectiveStatus: "open" | "closing_soon" | "closed" | "expired" | OpportunityStatus;
  isFeatured: boolean;
  tags: TagSummary[];
  publishedAt: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SearchResults {
  query: string;
  articles: Article[];
  opportunities: Opportunity[];
  totalCount: number;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface ArticleQueryParams {
  contentType?: ContentType;
  categorySlug?: string;
  topic?: string;
  region?: string;
  placement?: ContentPlacement;
  status?: ContentStatus | "all";
  query?: string;
  sort?: "latest" | "oldest";
  page?: number;
  pageSize?: number;
}

export type PublicArticle = Omit<Article, "scheduledFor">;
export type PublicOpportunity = Opportunity;

export interface PublicSearchResults {
  query: string;
  articles: PublicArticle[];
  opportunities: PublicOpportunity[];
  totalCount: number;
  limit: number;
  hasMore: boolean;
}

export interface HomepagePayload {
  settings: SiteSettingsMap;
  featuredArticle: PublicArticle | null;
  latestNews: PublicArticle[];
  featuredGuides: PublicArticle[];
  trendingArticles: PublicArticle[];
  closingSoonOpportunities: PublicOpportunity[];
  featuredOpportunities: PublicOpportunity[];
  categories: CategorySummary[];
}

export interface OpportunityQueryParams {
  opportunityType?: OpportunityType;
  region?: string;
  fundingType?: FundingType;
  workMode?: WorkMode;
  availability?: "open" | "closing_soon" | "expired" | "all";
  status?: OpportunityStatus | "all";
  featured?: boolean;
  query?: string;
  sort?: "deadline" | "latest";
  page?: number;
  pageSize?: number;
}

export interface SearchQueryParams {
  query: string;
  contentType?: ContentType | OpportunityType | "all";
  category?: string;
  region?: string;
  availability?: "open" | "all";
  limit?: number;
}

export interface SiteSettingsMap {
  siteName: string;
  tagline: string;
  heroHeadline: string;
  heroSubheadline: string;
  announcementText: string;
  announcementHref: string;
  contactEmail: string;
}
