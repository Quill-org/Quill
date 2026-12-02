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
  slug: string;
  title: string;
  excerpt: string;
  contentType: ContentType;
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
  summary: string;
  details: string[];
  applicationChecklist: string[];
}

export interface NavLinkItem {
  label: string;
  href: string;
}
