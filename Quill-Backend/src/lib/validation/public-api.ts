import { z } from "zod";
import type {
  ArticleQueryParams,
  ContentPlacement,
  ContentType,
  FundingType,
  OpportunityQueryParams,
  OpportunityType,
  SearchQueryParams,
  WorkMode,
} from "../../types/domain.ts";
import { ContentServiceError } from "../../types/service.ts";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "../query-helpers.ts";

const CONTENT_TYPES = ["article", "news", "guide", "discover"] as const satisfies readonly ContentType[];
const CONTENT_PLACEMENTS = [
  "hero",
  "featured",
  "trending",
  "homepage_news",
  "homepage_guides",
] as const satisfies readonly ContentPlacement[];
const OPPORTUNITY_TYPES = [
  "scholarship",
  "grant",
  "internship",
  "fellowship",
] as const satisfies readonly OpportunityType[];
const FUNDING_TYPES = [
  "fully_funded",
  "partial",
  "stipend",
  "paid",
  "unpaid",
  "grant",
  "varies",
] as const satisfies readonly FundingType[];
const WORK_MODES = ["remote", "onsite", "hybrid"] as const satisfies readonly WorkMode[];

export const MAX_PUBLIC_PAGE = 10_000;
export const MAX_SEARCH_LIMIT = 24;
export const DEFAULT_SEARCH_LIMIT = 12;
export const MAX_TAXONOMY_LIMIT = 100;

export const slugParamSchema = z
  .string()
  .trim()
  .min(2, "Slug must be at least 2 characters.")
  .max(220, "Slug must not exceed 220 characters.")
  .regex(
    /^[a-z0-9-]+$/,
    "Slug may only contain lowercase letters, numbers, and hyphens."
  );

export const newsletterTokenBodySchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(1, "A valid token is required.")
      .max(256, "Token exceeds maximum allowed length."),
  })
  .strict();

export type TaxonomyKind = "categories" | "tags" | "authors" | "all";
export type CategorySectionScope =
  | "all"
  | "news"
  | "article"
  | "guide"
  | "discover"
  | "opportunity";

export interface TaxonomyQueryParams {
  kind: TaxonomyKind;
  sectionScope?: CategorySectionScope;
  limit: number;
}

const TAXONOMY_KINDS = ["categories", "tags", "authors", "all"] as const;
const CATEGORY_SCOPES = [
  "all",
  "news",
  "article",
  "guide",
  "discover",
  "opportunity",
] as const;
const AVAILABILITY_FILTERS = [
  "open",
  "closing_soon",
  "expired",
  "all",
] as const;
const SEARCH_AVAILABILITY_FILTERS = ["open", "all"] as const;
const ARTICLE_SORTS = ["latest", "oldest"] as const;
const OPPORTUNITY_SORTS = ["deadline", "latest"] as const;
const SEARCH_TYPE_FILTERS = [
  "all",
  ...CONTENT_TYPES,
  ...OPPORTUNITY_TYPES,
] as const;

function nonEmptyQueryParam(
  searchParams: URLSearchParams,
  key: string
): string | undefined {
  const raw = searchParams.get(key);
  if (raw === null) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function booleanFlagSchema(fieldName: string) {
  return z
    .enum(["true", "false", "1", "0"], {
      message: `${fieldName} must be true, false, 1, or 0.`,
    })
    .transform((value) => value === "true" || value === "1");
}

function positiveIntQuerySchema(fieldName: string, max: number) {
  return z
    .string()
    .regex(/^\d+$/, `${fieldName} must be a positive whole number.`)
    .transform((value) => Number(value))
    .refine(
      (value) => Number.isSafeInteger(value) && value >= 1 && value <= max,
      `${fieldName} must be between 1 and ${max}.`
    );
}

function resolveOptionalPageSize(
  pageSize: number | undefined,
  limit: number | undefined,
  ctx: z.RefinementCtx,
  fallback: number
): number {
  if (
    pageSize !== undefined &&
    limit !== undefined &&
    pageSize !== limit
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["limit"],
      message:
        "Conflicting pageSize and limit parameters; specify only one or use identical values.",
    });
    return fallback;
  }
  return pageSize ?? limit ?? fallback;
}

function throwZodQueryError(error: z.ZodError, fallbackMessage: string): never {
  throw new ContentServiceError(
    "VALIDATION_ERROR",
    error.issues[0]?.message || fallbackMessage,
    error.flatten()
  );
}

export function parseSlugParam(rawSlug: string, label = "Resource"): string {
  const parsed = slugParamSchema.safeParse(rawSlug);
  if (!parsed.success) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      `${label} slug format is invalid.`,
      parsed.error.flatten()
    );
  }
  return parsed.data;
}

const detailQuerySchema = z.object({
  includeRelated: booleanFlagSchema("includeRelated").optional(),
});

export function parseDetailQuery(searchParams: URLSearchParams): {
  includeRelated: boolean;
} {
  const parsed = detailQuerySchema.safeParse({
    includeRelated: nonEmptyQueryParam(searchParams, "includeRelated"),
  });
  if (!parsed.success) {
    throwZodQueryError(parsed.error, "Invalid detail query parameters.");
  }
  return {
    includeRelated: parsed.data.includeRelated ?? false,
  };
}

const healthQuerySchema = z.object({
  settings: booleanFlagSchema("settings").optional(),
});

export function parseHealthQuery(searchParams: URLSearchParams): {
  includeSettings: boolean;
} {
  const parsed = healthQuerySchema.safeParse({
    settings: nonEmptyQueryParam(searchParams, "settings"),
  });
  if (!parsed.success) {
    throwZodQueryError(parsed.error, "Invalid health query parameters.");
  }
  return {
    includeSettings: parsed.data.settings ?? false,
  };
}

const articlesQueryRawSchema = z
  .object({
    type: z.enum(CONTENT_TYPES).optional(),
    category: z.string().max(120, "Category filter is too long.").optional(),
    topic: z.string().max(80, "Topic filter is too long.").optional(),
    region: z.string().max(100, "Region filter is too long.").optional(),
    placement: z.enum(CONTENT_PLACEMENTS).optional(),
    q: z.string().max(160, "Search query must not exceed 160 characters.").optional(),
    sort: z.enum(ARTICLE_SORTS).default("latest"),
    page: positiveIntQuerySchema("page", MAX_PUBLIC_PAGE).default(1),
    pageSize: positiveIntQuerySchema("pageSize", MAX_PAGE_SIZE).optional(),
    limit: positiveIntQuerySchema("limit", MAX_PAGE_SIZE).optional(),
    status: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["status"],
        message: "The status parameter is not supported on public endpoints.",
      });
    }
    resolveOptionalPageSize(data.pageSize, data.limit, ctx, DEFAULT_PAGE_SIZE);
  });

export function parseArticlesQuery(
  searchParams: URLSearchParams,
  options?: { fixedContentType?: ContentType }
): ArticleQueryParams {
  const parsed = articlesQueryRawSchema.safeParse({
    type: nonEmptyQueryParam(searchParams, "type"),
    category: nonEmptyQueryParam(searchParams, "category"),
    topic: nonEmptyQueryParam(searchParams, "topic"),
    region: nonEmptyQueryParam(searchParams, "region"),
    placement: nonEmptyQueryParam(searchParams, "placement"),
    q: nonEmptyQueryParam(searchParams, "q"),
    sort: nonEmptyQueryParam(searchParams, "sort"),
    page: nonEmptyQueryParam(searchParams, "page"),
    pageSize: nonEmptyQueryParam(searchParams, "pageSize"),
    limit: nonEmptyQueryParam(searchParams, "limit"),
    status: nonEmptyQueryParam(searchParams, "status"),
  });

  if (!parsed.success) {
    throwZodQueryError(parsed.error, "Invalid article query parameters.");
  }

  if (
    options?.fixedContentType &&
    parsed.data.type &&
    parsed.data.type !== options.fixedContentType
  ) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      `Query parameter 'type' must be '${options.fixedContentType}' or omitted for this endpoint.`,
      {
        fieldErrors: {
          type: [
            `Expected '${options.fixedContentType}', received '${parsed.data.type}'.`,
          ],
        },
      }
    );
  }

  const pageSize =
    parsed.data.pageSize ?? parsed.data.limit ?? DEFAULT_PAGE_SIZE;

  return {
    contentType: options?.fixedContentType ?? (parsed.data.type as ContentType | undefined),
    categorySlug: parsed.data.category,
    topic: parsed.data.topic,
    region: parsed.data.region,
    placement: parsed.data.placement as ContentPlacement | undefined,
    query: parsed.data.q,
    sort: parsed.data.sort,
    page: parsed.data.page,
    pageSize,
  };
}

const opportunitiesQueryRawSchema = z
  .object({
    type: z.enum(OPPORTUNITY_TYPES).optional(),
    region: z.string().max(100, "Region filter is too long.").optional(),
    fundingType: z.enum(FUNDING_TYPES).optional(),
    workMode: z.enum(WORK_MODES).optional(),
    availability: z.enum(AVAILABILITY_FILTERS).optional(),
    featured: booleanFlagSchema("featured").optional(),
    q: z.string().max(160, "Search query must not exceed 160 characters.").optional(),
    sort: z.enum(OPPORTUNITY_SORTS).default("deadline"),
    page: positiveIntQuerySchema("page", MAX_PUBLIC_PAGE).default(1),
    pageSize: positiveIntQuerySchema("pageSize", MAX_PAGE_SIZE).optional(),
    limit: positiveIntQuerySchema("limit", MAX_PAGE_SIZE).optional(),
    status: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["status"],
        message: "The status parameter is not supported on public endpoints.",
      });
    }
    resolveOptionalPageSize(data.pageSize, data.limit, ctx, DEFAULT_PAGE_SIZE);
  });

export function parseOpportunitiesQuery(
  searchParams: URLSearchParams
): OpportunityQueryParams {
  const parsed = opportunitiesQueryRawSchema.safeParse({
    type: nonEmptyQueryParam(searchParams, "type"),
    region: nonEmptyQueryParam(searchParams, "region"),
    fundingType: nonEmptyQueryParam(searchParams, "fundingType"),
    workMode: nonEmptyQueryParam(searchParams, "workMode"),
    availability: nonEmptyQueryParam(searchParams, "availability"),
    featured: nonEmptyQueryParam(searchParams, "featured"),
    q: nonEmptyQueryParam(searchParams, "q"),
    sort: nonEmptyQueryParam(searchParams, "sort"),
    page: nonEmptyQueryParam(searchParams, "page"),
    pageSize: nonEmptyQueryParam(searchParams, "pageSize"),
    limit: nonEmptyQueryParam(searchParams, "limit"),
    status: nonEmptyQueryParam(searchParams, "status"),
  });

  if (!parsed.success) {
    throwZodQueryError(parsed.error, "Invalid opportunity query parameters.");
  }

  const pageSize =
    parsed.data.pageSize ?? parsed.data.limit ?? DEFAULT_PAGE_SIZE;

  return {
    opportunityType: parsed.data.type as OpportunityType | undefined,
    region: parsed.data.region,
    fundingType: parsed.data.fundingType as FundingType | undefined,
    workMode: parsed.data.workMode as WorkMode | undefined,
    availability: parsed.data.availability,
    featured: parsed.data.featured,
    query: parsed.data.q,
    sort: parsed.data.sort,
    page: parsed.data.page,
    pageSize,
  };
}

const searchQueryRawSchema = z
  .object({
    q: z
      .string()
      .max(160, "Search query must not exceed 160 characters.")
      .optional()
      .default(""),
    type: z.enum(SEARCH_TYPE_FILTERS).default("all"),
    category: z.string().max(120, "Category filter is too long.").optional(),
    region: z.string().max(100, "Region filter is too long.").optional(),
    availability: z.enum(SEARCH_AVAILABILITY_FILTERS).default("all"),
    limit: positiveIntQuerySchema("limit", MAX_SEARCH_LIMIT).optional(),
    pageSize: positiveIntQuerySchema("pageSize", MAX_SEARCH_LIMIT).optional(),
    status: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.status !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["status"],
        message: "The status parameter is not supported on public endpoints.",
      });
    }
    resolveOptionalPageSize(data.pageSize, data.limit, ctx, DEFAULT_SEARCH_LIMIT);
  });

export function parseSearchQuery(
  searchParams: URLSearchParams
): Required<Pick<SearchQueryParams, "query" | "contentType" | "availability" | "limit">> &
  Pick<SearchQueryParams, "category" | "region"> {
  const parsed = searchQueryRawSchema.safeParse({
    q: nonEmptyQueryParam(searchParams, "q"),
    type: nonEmptyQueryParam(searchParams, "type"),
    category: nonEmptyQueryParam(searchParams, "category"),
    region: nonEmptyQueryParam(searchParams, "region"),
    availability: nonEmptyQueryParam(searchParams, "availability"),
    limit: nonEmptyQueryParam(searchParams, "limit"),
    pageSize: nonEmptyQueryParam(searchParams, "pageSize"),
    status: nonEmptyQueryParam(searchParams, "status"),
  });

  if (!parsed.success) {
    throwZodQueryError(parsed.error, "Invalid search query parameters.");
  }

  return {
    query: parsed.data.q,
    contentType: parsed.data.type,
    category: parsed.data.category,
    region: parsed.data.region,
    availability: parsed.data.availability,
    limit: parsed.data.limit ?? parsed.data.pageSize ?? DEFAULT_SEARCH_LIMIT,
  };
}

const taxonomyQueryRawSchema = z.object({
  kind: z.enum(TAXONOMY_KINDS).default("all"),
  sectionScope: z.enum(CATEGORY_SCOPES).optional(),
  limit: positiveIntQuerySchema("limit", MAX_TAXONOMY_LIMIT).default(MAX_TAXONOMY_LIMIT),
});

export function parseTaxonomyQuery(
  searchParams: URLSearchParams
): TaxonomyQueryParams {
  const parsed = taxonomyQueryRawSchema.safeParse({
    kind: nonEmptyQueryParam(searchParams, "kind"),
    sectionScope: nonEmptyQueryParam(searchParams, "sectionScope"),
    limit: nonEmptyQueryParam(searchParams, "limit"),
  });

  if (!parsed.success) {
    throwZodQueryError(parsed.error, "Invalid taxonomy query parameters.");
  }

  return {
    kind: parsed.data.kind,
    sectionScope: parsed.data.sectionScope,
    limit: parsed.data.limit,
  };
}
