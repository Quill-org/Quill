import { z } from "zod";

export const ENGAGEMENT_CONTENT_TYPES = [
  "article",
  "news",
  "guide",
  "discover",
  "opportunity",
] as const;

export type EngagementContentType = (typeof ENGAGEMENT_CONTENT_TYPES)[number];

export const ENGAGEMENT_FILTER_TYPES = [
  "all",
  ...ENGAGEMENT_CONTENT_TYPES,
] as const;

export type EngagementFilterType = (typeof ENGAGEMENT_FILTER_TYPES)[number];

export const REPORT_REASONS = [
  "inaccurate_information",
  "outdated_content",
  "spam_or_misleading",
  "inappropriate_content",
  "broken_link_or_resource",
  "other",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export const FORBIDDEN_ENGAGEMENT_FIELDS = [
  "userId",
  "readerId",
  "status",
  "reviewedBy",
  "moderationNotes",
  "id",
  "createdAt",
] as const;

export const MAX_ENGAGEMENT_PAGE_SIZE = 50;
export const DEFAULT_ENGAGEMENT_PAGE_SIZE = 24;
export const MAX_ENGAGEMENT_PAGE = 10_000;
export const MAX_REPORT_EXPLANATION_LENGTH = 1000;

export function findForbiddenEngagementFields(payload: unknown): string[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return [];
  }
  const forbidden = new Set<string>(FORBIDDEN_ENGAGEMENT_FIELDS);
  return Object.keys(payload).filter((key) => forbidden.has(key));
}

export const engagementTargetSchema = z
  .object({
    contentType: z.enum(ENGAGEMENT_CONTENT_TYPES, {
      message:
        "contentType must be article, news, guide, discover, or opportunity.",
    }),
    contentId: z
      .string()
      .trim()
      .min(1, "contentId is required.")
      .max(220, "contentId is too long."),
  })
  .strict();

export const contentReportBodySchema = z
  .object({
    contentType: z.enum(ENGAGEMENT_CONTENT_TYPES, {
      message:
        "contentType must be article, news, guide, discover, or opportunity.",
    }),
    contentId: z
      .string()
      .trim()
      .min(1, "contentId is required.")
      .max(220, "contentId is too long."),
    reason: z.enum(REPORT_REASONS, {
      message: "Select a valid report reason.",
    }),
    explanation: z
      .string()
      .trim()
      .max(
        MAX_REPORT_EXPLANATION_LENGTH,
        `Explanation must not exceed ${MAX_REPORT_EXPLANATION_LENGTH} characters.`
      )
      .optional(),
  })
  .strict()
  .transform((data) => ({
    ...data,
    explanation:
      data.explanation && data.explanation.length > 0
        ? data.explanation
        : undefined,
  }));

function nonEmptyParam(
  searchParams: URLSearchParams,
  key: string
): string | undefined {
  const raw = searchParams.get(key);
  if (raw === null) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function positiveIntSchema(fieldName: string, max: number) {
  return z
    .string()
    .regex(/^\d+$/, `${fieldName} must be a positive whole number.`)
    .transform((value) => Number(value))
    .refine(
      (value) => Number.isSafeInteger(value) && value >= 1 && value <= max,
      `${fieldName} must be between 1 and ${max}.`
    );
}

const listQuerySchema = z
  .object({
    type: z.enum(ENGAGEMENT_FILTER_TYPES).default("all"),
    page: positiveIntSchema("page", MAX_ENGAGEMENT_PAGE).default(1),
    pageSize: positiveIntSchema("pageSize", MAX_ENGAGEMENT_PAGE_SIZE).optional(),
    limit: positiveIntSchema("limit", MAX_ENGAGEMENT_PAGE_SIZE).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.pageSize !== undefined &&
      data.limit !== undefined &&
      data.pageSize !== data.limit
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["limit"],
        message:
          "Conflicting pageSize and limit parameters; specify only one or use equal values.",
      });
    }
  });

export interface ParsedEngagementListQuery {
  type: EngagementFilterType;
  page: number;
  pageSize: number;
}

export function parseEngagementListQuery(
  searchParams: URLSearchParams
):
  | { success: true; data: ParsedEngagementListQuery }
  | { success: false; message: string; details: unknown } {
  const parsed = listQuerySchema.safeParse({
    type: nonEmptyParam(searchParams, "type"),
    page: nonEmptyParam(searchParams, "page"),
    pageSize: nonEmptyParam(searchParams, "pageSize"),
    limit: nonEmptyParam(searchParams, "limit"),
  });
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ||
        "Invalid saved content query parameters.",
      details: parsed.error.flatten(),
    };
  }
  return {
    success: true,
    data: {
      type: parsed.data.type,
      page: parsed.data.page,
      pageSize:
        parsed.data.pageSize ??
        parsed.data.limit ??
        DEFAULT_ENGAGEMENT_PAGE_SIZE,
    },
  };
}

export function parseEngagementStatusQuery(searchParams: URLSearchParams):
  | {
      success: true;
      data: { contentType: EngagementContentType; contentId: string };
    }
  | { success: false; message: string; details: unknown } {
  const parsed = engagementTargetSchema.safeParse({
    contentType: nonEmptyParam(searchParams, "contentType"),
    contentId: nonEmptyParam(searchParams, "contentId"),
  });
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ||
        "Specify valid contentType and contentId query parameters.",
      details: parsed.error.flatten(),
    };
  }
  return { success: true, data: parsed.data };
}

export type EngagementDeleteSelector =
  | { id: string }
  | { contentType: EngagementContentType; contentId: string };

export function parseEngagementDeleteQuery(searchParams: URLSearchParams):
  | { success: true; data: EngagementDeleteSelector }
  | { success: false; message: string; details?: unknown } {
  const id = nonEmptyParam(searchParams, "id");
  if (id) {
    if (id.length > 220) {
      return { success: false, message: "Record identifier is too long." };
    }
    return { success: true, data: { id } };
  }

  const targetParsed = engagementTargetSchema.safeParse({
    contentType: nonEmptyParam(searchParams, "contentType"),
    contentId: nonEmptyParam(searchParams, "contentId"),
  });
  if (!targetParsed.success) {
    return {
      success: false,
      message: "Specify ?id=<recordId> or ?contentType=...&contentId=....",
      details: targetParsed.error.flatten(),
    };
  }
  return { success: true, data: targetParsed.data };
}
