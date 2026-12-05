import { z } from "zod";
import {
  isSafeHttpUrl,
  MAX_ARTICLE_MARKDOWN_LENGTH,
  MAX_OPPORTUNITY_MARKDOWN_LENGTH,
  validateSafeMarkdown,
} from "@/server/lib/markdown";

const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(2048, "URL is too long")
  .refine(isSafeHttpUrl, "URL must use http:// or https://");

const optionalSafeHttpUrlSchema = z
  .union([safeHttpUrlSchema, z.literal("")])
  .optional()
  .nullable();

function safeMarkdownField(options: {
  min?: number;
  max: number;
  minMessage?: string;
}) {
  let schema = z.string().trim();
  if (typeof options.min === "number") {
    schema = schema.min(options.min, options.minMessage);
  }
  return schema
    .max(options.max, `Content must not exceed ${options.max} characters`)
    .superRefine((value, ctx) => {
      if (!value) return;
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

export const contentInputSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(220),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(220)
    .regex(/^[a-z0-9-]+$/, "Slug may only contain lowercase letters, numbers, and hyphens")
    .optional(),
  contentType: z.enum(["article", "news", "guide", "discover"]),
  summary: z.string().trim().min(10, "Summary must be at least 10 characters").max(600),
  bodyMarkdown: safeMarkdownField({
    min: 20,
    max: MAX_ARTICLE_MARKDOWN_LENGTH,
    minMessage: "Body content must be at least 20 characters",
  }),
  coverImageUrl: optionalSafeHttpUrlSchema,
  coverImageAlt: z.string().trim().max(240).optional().nullable(),
  categoryId: z.string().trim().optional().nullable(),
  authorId: z.string().trim().optional().nullable(),
  region: z.string().trim().max(100).optional().nullable(),
  sourceName: z.string().trim().max(160).optional().nullable(),
  sourceUrl: optionalSafeHttpUrlSchema,
  sources: z
    .array(
      z.object({
        label: z.string().trim().min(2).max(160),
        url: safeHttpUrlSchema,
        keyword: z.string().trim().max(120).optional(),
      })
    )
    .max(20)
    .default([]),
  topics: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
  placements: z
    .array(
      z.enum(["hero", "featured", "trending", "homepage_news", "homepage_guides"])
    )
    .default([]),
  tagIds: z.array(z.string().trim()).default([]),
  status: z
    .enum([
      "draft",
      "submitted",
      "in_review",
      "revision_requested",
      "approved",
      "review",
      "published",
      "archived",
    ])
    .default("draft"),
  publishedAt: z.string().datetime().optional().nullable(),
  scheduledFor: z.string().datetime().optional().nullable(),
  seoTitle: z.string().trim().max(160).optional().nullable(),
  seoDescription: z.string().trim().max(320).optional().nullable(),
});

export const opportunityInputSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(220),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(220)
    .regex(/^[a-z0-9-]+$/, "Slug may only contain lowercase letters, numbers, and hyphens")
    .optional(),
  opportunityType: z.enum(["scholarship", "grant", "internship", "fellowship"]),
  providerName: z.string().trim().min(2, "Organization or provider is required").max(180),
  summary: z.string().trim().min(10, "Summary must be at least 10 characters").max(600),
  descriptionMarkdown: safeMarkdownField({
    min: 20,
    max: MAX_OPPORTUNITY_MARKDOWN_LENGTH,
    minMessage: "Description must be at least 20 characters",
  }),
  eligibilityMarkdown: safeMarkdownField({
    max: MAX_OPPORTUNITY_MARKDOWN_LENGTH,
  })
    .optional()
    .nullable(),
  requirementsMarkdown: safeMarkdownField({
    max: MAX_OPPORTUNITY_MARKDOWN_LENGTH,
  })
    .optional()
    .nullable(),
  benefitsMarkdown: safeMarkdownField({
    max: MAX_OPPORTUNITY_MARKDOWN_LENGTH,
  })
    .optional()
    .nullable(),
  eligibleCountries: z.array(z.string().trim().min(1)).default([]),
  eligibleRegions: z.array(z.string().trim().min(1)).default([]),
  disciplines: z.array(z.string().trim().min(1)).default([]),
  degreeLevel: z.string().trim().max(120).optional().nullable(),
  fundingType: z
    .enum(["fully_funded", "partial", "stipend", "paid", "unpaid", "grant", "varies"])
    .optional()
    .nullable(),
  fundingAmount: z.string().trim().max(160).optional().nullable(),
  workMode: z.enum(["remote", "onsite", "hybrid"]).optional().nullable(),
  duration: z.string().trim().max(120).optional().nullable(),
  location: z.string().trim().max(160).optional().nullable(),
  skills: z.array(z.string().trim().min(1)).default([]),
  deadlineType: z.enum(["fixed", "rolling", "ongoing"]).default("fixed"),
  deadlineAt: z.string().datetime().optional().nullable(),
  sourceUrl: safeHttpUrlSchema,
  applicationUrl: safeHttpUrlSchema,
  verificationStatus: z
    .enum(["unverified", "reviewed", "verified", "needs_recheck"])
    .default("unverified"),
  status: z
    .enum(["draft", "review", "published", "closed", "expired", "archived"])
    .default("draft"),
  isFeatured: z.boolean().default(false),
  tagIds: z.array(z.string().trim()).default([]),
  publishedAt: z.string().datetime().optional().nullable(),
  seoTitle: z.string().trim().max(160).optional().nullable(),
  seoDescription: z.string().trim().max(320).optional().nullable(),
});

export const newsletterSubscribeSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(254),
});

export const contactMessageSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(120),
  email: z.string().trim().email("Enter a valid email address").max(254),
  subject: z.string().trim().min(3, "Enter a subject").max(180),
  message: z
    .string()
    .trim()
    .min(10, "Message must be at least 10 characters")
    .max(4000),
});

export const analyticsMetadataSchema = z
  .object({
    source: z
      .enum(["homepage", "listing", "detail", "search_modal", "newsletter", "unknown"])
      .optional(),
    placement: z
      .string()
      .trim()
      .regex(/^[a-z0-9_-]{1,40}$/, "Invalid placement identifier")
      .optional(),
    linkKind: z
      .enum(["application", "source", "reference", "internal"])
      .optional(),
    contentType: z
      .enum(["article", "news", "guide", "discover", "scholarship", "grant", "internship", "fellowship"])
      .optional(),
    resultCount: z.number().int().min(0).max(10_000).optional(),
    pagePath: z
      .string()
      .trim()
      .regex(/^\/[a-zA-Z0-9/_-]{0,180}$/, "Invalid pagePath")
      .optional(),
    referrerPath: z
      .string()
      .trim()
      .regex(/^\/[a-zA-Z0-9/_-]{0,180}$/, "Invalid referrerPath")
      .optional(),
    targetHost: z
      .string()
      .trim()
      .regex(/^[a-z0-9.-]{3,120}$/i, "Invalid targetHost")
      .optional(),
  })
  .strict();

export const analyticsEventSchema = z
  .object({
    eventType: z.enum(["page_view", "outbound_click", "search"]),
    entityType: z.enum(["article", "opportunity", "site"]).optional(),
    entityId: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]{3,120}$/, "Invalid entityId format")
      .optional(),
    entitySlug: z
      .string()
      .trim()
      .regex(/^[a-z0-9-]{2,220}$/, "Invalid entitySlug format")
      .optional(),
    searchQuery: z
      .string()
      .trim()
      .min(2, "Search query must be at least 2 characters")
      .max(160, "Search query must not exceed 160 characters")
      .optional(),
    metadata: analyticsMetadataSchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const resolvedEntityType = data.entityType ?? "site";
    const hasEntityTarget = Boolean(data.entityId || data.entitySlug);

    if (data.eventType === "search") {
      if (resolvedEntityType !== "site") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["entityType"],
          message: "Search events must target entityType 'site'.",
        });
      }
      if (!data.searchQuery) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["searchQuery"],
          message: "searchQuery is required for search events.",
        });
      }
      if (hasEntityTarget) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["entitySlug"],
          message: "Search events cannot include entityId or entitySlug.",
        });
      }
      return;
    }

    if (data.searchQuery) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["searchQuery"],
        message: "searchQuery is only permitted for search events.",
      });
    }

    if (data.eventType === "outbound_click") {
      if (resolvedEntityType === "site") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["entityType"],
          message:
            "outbound_click events must target an 'article' or 'opportunity'.",
        });
      }
      if (!hasEntityTarget) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["entitySlug"],
          message:
            "outbound_click events require entityId or entitySlug.",
        });
      }
      return;
    }

    // page_view
    if (resolvedEntityType !== "site" && !hasEntityTarget) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["entitySlug"],
        message:
          "Article and opportunity page_view events require entityId or entitySlug.",
      });
    }
    if (resolvedEntityType === "site" && hasEntityTarget) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["entitySlug"],
        message: "Site-level page_view events cannot include entityId or entitySlug.",
      });
    }
  });

export const categoryInputSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  description: z.string().trim().max(280).optional().nullable(),
  sectionScope: z
    .enum(["all", "news", "article", "guide", "discover", "opportunity"])
    .default("all"),
});

export const tagInputSchema = z.object({
  name: z.string().trim().min(2).max(60),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
});

export const authorInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  roleTitle: z.string().trim().max(120).optional().nullable(),
  bio: z.string().trim().max(600).optional().nullable(),
  avatarUrl: optionalSafeHttpUrlSchema,
});

export const accountProfileUpdateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(100, "Name must not exceed 100 characters")
      .optional(),
    image: optionalSafeHttpUrlSchema,
  })
  .strict()
  .refine(
    (data) => data.name !== undefined || data.image !== undefined,
    "At least one profile field (name or image) must be provided."
  );

export const accountPasswordChangeSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Current password is required")
      .max(128, "Password is too long"),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters")
      .max(128, "New password must not exceed 128 characters")
      .refine(
        (value) => value.trim().length >= 8,
        "New password cannot consist primarily of whitespace."
      ),
    revokeOtherSessions: z.boolean().optional().default(true),
  })
  .strict()
  .refine(
    (data) => data.newPassword !== data.currentPassword,
    "New password must differ from your current password."
  );
