import { z } from "zod";
import {
  isSafeHttpUrl,
  MAX_ARTICLE_MARKDOWN_LENGTH,
  validateSafeMarkdown,
} from "../markdown.ts";

export const WRITER_CONTENT_TYPES = [
  "article",
  "news",
  "guide",
  "discover",
] as const;

export type WriterContentType = (typeof WRITER_CONTENT_TYPES)[number];

export const WRITER_DRAFT_STATUS_FILTERS = [
  "all",
  "draft",
  "submitted",
  "in_review",
  "revision_requested",
  "approved",
  "published",
  "archived",
  "review",
] as const;

export type WriterDraftStatusFilter =
  (typeof WRITER_DRAFT_STATUS_FILTERS)[number];

export const FORBIDDEN_WRITER_DRAFT_FIELDS = [
  "status",
  "publishedAt",
  "scheduledFor",
  "placements",
  "authorId",
  "createdByUserId",
  "id",
  "createdAt",
  "updatedAt",
] as const;

export const FORBIDDEN_WRITER_PROFILE_FIELDS = [
  "userId",
  "id",
  "role",
  "permissions",
  "banned",
  "banReason",
  "banExpires",
  "emailVerified",
  "createdAt",
] as const;

export const MAX_WRITER_PAGE_SIZE = 50;
export const DEFAULT_WRITER_PAGE_SIZE = 24;
export const MAX_WRITER_PAGE = 10_000;

const SLUG_REGEX = /^[a-z0-9-]+$/;

const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(2048, "URL is too long.")
  .refine(isSafeHttpUrl, "URL must use http:// or https://.");

const optionalSafeHttpUrlSchema = z
  .union([safeHttpUrlSchema, z.literal("")])
  .optional()
  .nullable();

function safeMarkdownBodySchema(minLength: number) {
  return z
    .string()
    .trim()
    .min(minLength, `Body content must be at least ${minLength} characters.`)
    .max(
      MAX_ARTICLE_MARKDOWN_LENGTH,
      `Body content must not exceed ${MAX_ARTICLE_MARKDOWN_LENGTH} characters.`
    )
    .superRefine((value, ctx) => {
      const check = validateSafeMarkdown(value);
      if (!check.valid) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            check.issues[0] ||
            "Markdown contains unsupported HTML or unsafe URL schemes.",
        });
      }
    });
}

export function findForbiddenFields(
  payload: unknown,
  forbiddenKeys: readonly string[]
): string[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return [];
  }
  const forbidden = new Set<string>(forbiddenKeys);
  return Object.keys(payload).filter((key) => forbidden.has(key));
}

const writerDraftFields = {
  title: z
    .string()
    .trim()
    .min(3, "Title must be at least 3 characters.")
    .max(220, "Title must not exceed 220 characters."),
  slug: z
    .union([
      z
        .string()
        .trim()
        .min(2, "Slug must be at least 2 characters.")
        .max(220, "Slug must not exceed 220 characters.")
        .regex(
          SLUG_REGEX,
          "Slug may only contain lowercase letters, numbers, and hyphens."
        ),
      z.literal(""),
    ])
    .optional()
    .transform((v) => (v ? v : undefined)),
  contentType: z.enum(WRITER_CONTENT_TYPES, {
    message: "Content type must be article, news, guide, or discover.",
  }),
  summary: z
    .string()
    .trim()
    .min(10, "Summary must be at least 10 characters.")
    .max(600, "Summary must not exceed 600 characters."),
  bodyMarkdown: safeMarkdownBodySchema(20),
  coverImageUrl: optionalSafeHttpUrlSchema,
  coverImageAlt: z
    .string()
    .trim()
    .max(240, "Image alt text must not exceed 240 characters.")
    .optional()
    .nullable(),
  categoryId: z
    .string()
    .trim()
    .max(120, "Category identifier is too long.")
    .optional()
    .nullable(),
  region: z
    .string()
    .trim()
    .max(100, "Region must not exceed 100 characters.")
    .optional()
    .nullable(),
  sourceName: z
    .string()
    .trim()
    .max(160, "Source name must not exceed 160 characters.")
    .optional()
    .nullable(),
  sourceUrl: optionalSafeHttpUrlSchema,
  seoTitle: z
    .string()
    .trim()
    .max(160, "SEO title must not exceed 160 characters.")
    .optional()
    .nullable(),
  seoDescription: z
    .string()
    .trim()
    .max(320, "SEO description must not exceed 320 characters.")
    .optional()
    .nullable(),
};

const topicsArraySchema = z
  .array(z.string().trim().min(1).max(60))
  .max(12, "Up to 12 topics are allowed.");

const tagIdsArraySchema = z
  .array(z.string().trim().min(1).max(120))
  .max(15, "Up to 15 tags are allowed.");

export const writerDraftCreateSchema = z
  .object({
    ...writerDraftFields,
    topics: topicsArraySchema.default([]),
    tagIds: tagIdsArraySchema.default([]),
  })
  .strict();

export const writerDraftUpdateSchema = z
  .object({
    ...writerDraftFields,
    topics: topicsArraySchema,
    tagIds: tagIdsArraySchema,
  })
  .partial()
  .strict()
  .refine(
    (data) => Object.keys(data).length > 0,
    "Provide at least one field to update the draft."
  );

export const writerProfileUpdateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Display name must be between 2 and 100 characters.")
      .max(100, "Display name must not exceed 100 characters.")
      .optional(),
    slug: z
      .string()
      .trim()
      .min(2, "Author slug must be between 2 and 120 characters.")
      .max(120, "Author slug must not exceed 120 characters.")
      .regex(
        SLUG_REGEX,
        "Author slug may only contain lowercase letters, numbers, and hyphens."
      )
      .optional(),
    roleTitle: z
      .string()
      .trim()
      .max(120, "Role title must not exceed 120 characters.")
      .optional()
      .nullable(),
    bio: z
      .string()
      .trim()
      .max(1000, "Biography must not exceed 1000 characters.")
      .optional()
      .nullable(),
    avatarUrl: optionalSafeHttpUrlSchema,
  })
  .strict()
  .refine(
    (data) =>
      data.name !== undefined ||
      data.slug !== undefined ||
      data.roleTitle !== undefined ||
      data.bio !== undefined ||
      data.avatarUrl !== undefined,
    "Provide at least one writer profile field to update."
  );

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

const writerDraftListQuerySchema = z
  .object({
    type: z.enum(["all", ...WRITER_CONTENT_TYPES]).default("all"),
    status: z.enum(WRITER_DRAFT_STATUS_FILTERS).default("all"),
    q: z.string().trim().max(160, "Search query is too long.").optional(),
    page: positiveIntSchema("page", MAX_WRITER_PAGE).default(1),
    pageSize: positiveIntSchema("pageSize", MAX_WRITER_PAGE_SIZE).optional(),
    limit: positiveIntSchema("limit", MAX_WRITER_PAGE_SIZE).optional(),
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
          "Conflicting pageSize and limit parameters; specify only one or use identical values.",
      });
    }
  });

export interface ParsedWriterDraftListQuery {
  type: "all" | WriterContentType;
  status: WriterDraftStatusFilter;
  q?: string;
  page: number;
  pageSize: number;
}

export function parseWriterDraftListQuery(
  searchParams: URLSearchParams
):
  | { success: true; data: ParsedWriterDraftListQuery }
  | { success: false; message: string; details: unknown } {
  const parsed = writerDraftListQuerySchema.safeParse({
    type: nonEmptyParam(searchParams, "type"),
    status: nonEmptyParam(searchParams, "status"),
    q: nonEmptyParam(searchParams, "q"),
    page: nonEmptyParam(searchParams, "page"),
    pageSize: nonEmptyParam(searchParams, "pageSize"),
    limit: nonEmptyParam(searchParams, "limit"),
  });
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ||
        "Invalid writer draft query parameters.",
      details: parsed.error.flatten(),
    };
  }
  return {
    success: true,
    data: {
      type: parsed.data.type,
      status: parsed.data.status,
      q: parsed.data.q,
      page: parsed.data.page,
      pageSize:
        parsed.data.pageSize ?? parsed.data.limit ?? DEFAULT_WRITER_PAGE_SIZE,
    },
  };
}
