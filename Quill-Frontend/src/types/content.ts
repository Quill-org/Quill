export type ContentType = "article" | "news" | "guide";

export type ContentPlacement =
  | "hero"
  | "latest"
  | "news-feed"
  | "guides-index";

export type NewsRegion = "Nigeria" | "International";

export type OpportunityType =
  | "Scholarship"
  | "Fellowship"
  | "Grant"
  | "Internship";

export type OpportunityStatus = "open" | "closing-soon" | "closed";

export interface Author {
  name: string;
  role: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sectionScope: string;
}

export interface Tag {
  id: string;
  name: string;
  slug: string;
}

export interface AuthorProfile {
  id: string;
  name: string;
  slug: string;
  roleTitle: string | null;
  bio: string | null;
  avatarUrl: string | null;
}

export interface ArticleSection {
  heading: string;
  paragraphs: string[];
}

export interface ArticleSource {
  title: string;
  publisher: string;
  author?: string;
  url: string;
  publishedAt?: string;
  sourceType: "primary" | "secondary";
  supports: string;
}

export interface Article {
  id?: string;
  slug: string;
  title: string;
  excerpt: string;
  contentType: ContentType;
  engagementType?: "article" | "news" | "guide" | "discover";
  placements: ContentPlacement[];
  category: string;
  topics: string[];
  series?: string;
  editorialFormat?: string;
  region?: NewsRegion;
  publishedAt: string;
  readingTime: string;
  image?: string;
  imageAlt?: string;
  imageCaption?: string;
  imageCredit?: string;
  author: Author;
  body: string[];
  bodyMarkdown?: string;
  updatedAt?: string;
  sections?: ArticleSection[];
  keyTakeaways?: string[];
  sources?: ArticleSource[];
}

export interface Opportunity {
  id?: string;
  slug: string;
  title: string;
  organization: string;
  type: OpportunityType;
  status: OpportunityStatus;
  deadline: string;
  location: string;
  funding?: string;
  eligibility: string;
  applicationUrl?: string;
  sourceUrl?: string;
  summary: string;
  details: string[];
  descriptionMarkdown?: string;
  benefitsMarkdown?: string;
  workMode?: string;
  duration?: string;
  applicationChecklist: string[];
}

export interface NavLinkItem {
  label: string;
  href: string;
}
