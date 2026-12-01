import { z } from "zod";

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
  bodyMarkdown: z.string().trim().min(20, "Body content must be at least 20 characters"),
  coverImageUrl: z.string().trim().url().optional().or(z.literal("")).nullable(),
  coverImageAlt: z.string().trim().max(240).optional().nullable(),
  categoryId: z.string().trim().optional().nullable(),
  authorId: z.string().trim().optional().nullable(),
  region: z.string().trim().max(100).optional().nullable(),
  sourceName: z.string().trim().max(160).optional().nullable(),
  sourceUrl: z.string().trim().url().optional().or(z.literal("")).nullable(),
  sources: z
    .array(
      z.object({
        label: z.string().trim().min(2).max(160),
        url: z.string().trim().url(),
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
  status: z.enum(["draft", "review", "published", "archived"]).default("draft"),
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
  descriptionMarkdown: z
    .string()
    .trim()
    .min(20, "Description must be at least 20 characters"),
  eligibilityMarkdown: z.string().trim().optional().nullable(),
  requirementsMarkdown: z.string().trim().optional().nullable(),
  benefitsMarkdown: z.string().trim().optional().nullable(),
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
  sourceUrl: z.string().trim().url("A valid official source URL is required"),
  applicationUrl: z
    .string()
    .trim()
    .url("A valid official application URL is required"),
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

export const analyticsEventSchema = z.object({
  eventType: z.enum(["page_view", "outbound_click", "search"]),
  entityType: z.enum(["article", "opportunity", "site"]).optional(),
  entityId: z.string().trim().max(120).optional(),
  entitySlug: z.string().trim().max(220).optional(),
  searchQuery: z.string().trim().max(200).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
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
  avatarUrl: z.string().trim().url().optional().or(z.literal("")).nullable(),
});
