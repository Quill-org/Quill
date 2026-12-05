import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  timestamp,
  boolean,
  integer,
  jsonb,
  primaryKey,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { user, session, account, verification } from "./auth-schema";

export { user, session, account, verification };

export const authors = pgTable(
  "authors",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    roleTitle: text("role_title"),
    bio: text("bio"),
    avatarUrl: text("avatar_url"),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("authors_user_id_idx").on(table.userId),
    uniqueIndex("authors_user_id_uniq")
      .on(table.userId)
      .where(sql`${table.userId} IS NOT NULL`),
  ]
);

export const categories = pgTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  sectionScope: text("section_scope").default("all").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const tags = pgTable("tags", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const contents = pgTable(
  "contents",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    contentType: text("content_type").notNull(), // article | news | guide | discover
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    bodyMarkdown: text("body_markdown").notNull(),
    coverImageUrl: text("cover_image_url"),
    coverImageAlt: text("cover_image_alt"),
    categoryId: text("category_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    authorId: text("author_id").references(() => authors.id, {
      onDelete: "set null",
    }),
    region: text("region"),
    sourceName: text("source_name"),
    sourceUrl: text("source_url"),
    sources: jsonb("sources")
      .$type<{ label: string; url: string; keyword?: string }[]>()
      .default([])
      .notNull(),
    topics: jsonb("topics").$type<string[]>().default([]).notNull(),
    placements: jsonb("placements").$type<string[]>().default([]).notNull(),
    readingTimeMinutes: integer("reading_time_minutes").default(4).notNull(),
    status: text("status").default("draft").notNull(), // draft | submitted | in_review | revision_requested | approved | published | archived
    publishedAt: timestamp("published_at", { withTimezone: true }),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("contents_type_status_idx").on(table.contentType, table.status),
    index("contents_published_at_idx").on(table.publishedAt),
    index("contents_status_published_at_idx").on(table.status, table.publishedAt),
    index("contents_status_scheduled_for_idx").on(
      table.status,
      table.scheduledFor
    ),
    index("contents_category_id_idx").on(table.categoryId),
    index("contents_author_id_idx").on(table.authorId),
    index("contents_created_by_user_idx").on(table.createdByUserId),
  ]
);

export const contentTags = pgTable(
  "content_tags",
  {
    contentId: text("content_id")
      .notNull()
      .references(() => contents.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.contentId, table.tagId] }),
    index("content_tags_tag_id_idx").on(table.tagId),
  ]
);

export const opportunities = pgTable(
  "opportunities",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    opportunityType: text("opportunity_type").notNull(), // scholarship | grant | internship | fellowship
    title: text("title").notNull(),
    providerName: text("provider_name").notNull(),
    summary: text("summary").notNull(),
    descriptionMarkdown: text("description_markdown").notNull(),
    eligibilityMarkdown: text("eligibility_markdown"),
    requirementsMarkdown: text("requirements_markdown"),
    benefitsMarkdown: text("benefits_markdown"),
    eligibleCountries: jsonb("eligible_countries")
      .$type<string[]>()
      .default([])
      .notNull(),
    eligibleRegions: jsonb("eligible_regions")
      .$type<string[]>()
      .default([])
      .notNull(),
    disciplines: jsonb("disciplines").$type<string[]>().default([]).notNull(),
    degreeLevel: text("degree_level"),
    fundingType: text("funding_type"), // fully_funded | partial | stipend | paid | unpaid | grant | varies
    fundingAmount: text("funding_amount"),
    workMode: text("work_mode"), // remote | onsite | hybrid
    duration: text("duration"),
    location: text("location"),
    skills: jsonb("skills").$type<string[]>().default([]).notNull(),
    deadlineType: text("deadline_type").default("fixed").notNull(), // fixed | rolling | ongoing
    deadlineAt: timestamp("deadline_at", { withTimezone: true }),
    sourceUrl: text("source_url").notNull(),
    applicationUrl: text("application_url").notNull(),
    verificationStatus: text("verification_status")
      .default("unverified")
      .notNull(), // unverified | reviewed | verified | needs_recheck
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    verifiedByUserId: text("verified_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    status: text("status").default("draft").notNull(), // draft | review | published | closed | expired | archived
    isFeatured: boolean("is_featured").default(false).notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("opportunities_type_status_idx").on(table.opportunityType, table.status),
    index("opportunities_deadline_at_idx").on(table.deadlineAt),
    index("opportunities_status_deadline_idx").on(table.status, table.deadlineAt),
    index("opportunities_featured_status_idx").on(table.isFeatured, table.status),
    index("opportunities_created_by_user_idx").on(table.createdByUserId),
  ]
);

export const opportunityTags = pgTable(
  "opportunity_tags",
  {
    opportunityId: text("opportunity_id")
      .notNull()
      .references(() => opportunities.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.opportunityId, table.tagId] }),
    index("opportunity_tags_tag_id_idx").on(table.tagId),
  ]
);

export const mediaAssets = pgTable(
  "media_assets",
  {
    id: text("id").primaryKey(),
    url: text("url").notNull(),
    pathname: text("pathname").notNull(),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    altText: text("alt_text"),
    uploadedByUserId: text("uploaded_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("media_assets_created_at_idx").on(table.createdAt),
    index("media_assets_uploaded_by_idx").on(table.uploadedByUserId),
  ]
);

export const newsletterSubscribers = pgTable(
  "newsletter_subscribers",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull().unique(),
    status: text("status").default("pending").notNull(), // pending | active | unsubscribed
    confirmationToken: text("confirmation_token").notNull(),
    confirmationExpiresAt: timestamp("confirmation_expires_at", {
      withTimezone: true,
    }),
    unsubscribeToken: text("unsubscribe_token").notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("newsletter_subscribers_status_idx").on(table.status),
    index("newsletter_subscribers_confirmation_token_idx").on(
      table.confirmationToken
    ),
    index("newsletter_subscribers_unsubscribe_token_idx").on(
      table.unsubscribeToken
    ),
  ]
);

export const contactMessages = pgTable(
  "contact_messages",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    subject: text("subject").notNull(),
    message: text("message").notNull(),
    status: text("status").default("new").notNull(), // new | read | resolved
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("contact_messages_status_created_idx").on(
      table.status,
      table.createdAt
    ),
  ]
);

export const analyticsEvents = pgTable(
  "analytics_events",
  {
    id: text("id").primaryKey(),
    eventType: text("event_type").notNull(), // page_view | outbound_click | search
    entityType: text("entity_type"), // article | opportunity | site
    entityId: text("entity_id"),
    entitySlug: text("entity_slug"),
    searchQuery: text("search_query"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("analytics_events_type_created_idx").on(
      table.eventType,
      table.createdAt
    ),
    index("analytics_events_type_slug_idx").on(
      table.eventType,
      table.entitySlug
    ),
    index("analytics_events_type_query_idx").on(
      table.eventType,
      table.searchQuery
    ),
  ]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    details: jsonb("details").$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("audit_logs_actor_created_idx").on(
      table.actorUserId,
      table.createdAt
    ),
    index("audit_logs_action_created_idx").on(table.action, table.createdAt),
    index("audit_logs_entity_created_idx").on(
      table.entityType,
      table.entityId,
      table.createdAt
    ),
    index("audit_logs_created_at_idx").on(table.createdAt),
  ]
);

export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").default(0).notNull(),
    resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("rate_limits_reset_at_idx").on(table.resetAt)]
);

export const bookmarks = pgTable(
  "bookmarks",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    contentType: text("content_type").notNull(), // article | news | guide | discover | opportunity
    contentId: text("content_id").references(() => contents.id, {
      onDelete: "cascade",
    }),
    opportunityId: text("opportunity_id").references(() => opportunities.id, {
      onDelete: "cascade",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("bookmarks_user_content_uniq")
      .on(table.userId, table.contentId)
      .where(sql`${table.contentId} IS NOT NULL`),
    uniqueIndex("bookmarks_user_opportunity_uniq")
      .on(table.userId, table.opportunityId)
      .where(sql`${table.opportunityId} IS NOT NULL`),
    index("bookmarks_user_created_idx").on(table.userId, table.createdAt),
    index("bookmarks_user_type_created_idx").on(
      table.userId,
      table.contentType,
      table.createdAt
    ),
    index("bookmarks_content_id_idx").on(table.contentId),
    index("bookmarks_opportunity_id_idx").on(table.opportunityId),
    check(
      "bookmarks_target_xor_chk",
      sql`((${table.contentId} IS NOT NULL AND ${table.opportunityId} IS NULL) OR (${table.contentId} IS NULL AND ${table.opportunityId} IS NOT NULL))`
    ),
  ]
);

export const favorites = pgTable(
  "favorites",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    contentType: text("content_type").notNull(), // article | news | guide | discover | opportunity
    contentId: text("content_id").references(() => contents.id, {
      onDelete: "cascade",
    }),
    opportunityId: text("opportunity_id").references(() => opportunities.id, {
      onDelete: "cascade",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("favorites_user_content_uniq")
      .on(table.userId, table.contentId)
      .where(sql`${table.contentId} IS NOT NULL`),
    uniqueIndex("favorites_user_opportunity_uniq")
      .on(table.userId, table.opportunityId)
      .where(sql`${table.opportunityId} IS NOT NULL`),
    index("favorites_user_created_idx").on(table.userId, table.createdAt),
    index("favorites_user_type_created_idx").on(
      table.userId,
      table.contentType,
      table.createdAt
    ),
    index("favorites_content_id_idx").on(table.contentId),
    index("favorites_opportunity_id_idx").on(table.opportunityId),
    check(
      "favorites_target_xor_chk",
      sql`((${table.contentId} IS NOT NULL AND ${table.opportunityId} IS NULL) OR (${table.contentId} IS NULL AND ${table.opportunityId} IS NOT NULL))`
    ),
  ]
);

export const contentReports = pgTable(
  "content_reports",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    contentType: text("content_type").notNull(), // article | news | guide | discover | opportunity
    contentId: text("content_id").references(() => contents.id, {
      onDelete: "cascade",
    }),
    opportunityId: text("opportunity_id").references(() => opportunities.id, {
      onDelete: "cascade",
    }),
    contentSlug: text("content_slug").notNull(),
    reason: text("reason").notNull(), // inaccurate_information | outdated_content | spam_or_misleading | inappropriate_content | broken_link_or_resource | other
    explanation: text("explanation"),
    status: text("status").default("pending").notNull(), // pending | reviewed | resolved | dismissed
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("content_reports_user_content_pending_uniq")
      .on(table.userId, table.contentId)
      .where(sql`${table.contentId} IS NOT NULL AND ${table.status} = 'pending'`),
    uniqueIndex("content_reports_user_opportunity_pending_uniq")
      .on(table.userId, table.opportunityId)
      .where(
        sql`${table.opportunityId} IS NOT NULL AND ${table.status} = 'pending'`
      ),
    index("content_reports_user_created_idx").on(table.userId, table.createdAt),
    index("content_reports_status_created_idx").on(
      table.status,
      table.createdAt
    ),
    index("content_reports_content_id_idx").on(table.contentId),
    index("content_reports_opportunity_id_idx").on(table.opportunityId),
    check(
      "content_reports_target_xor_chk",
      sql`((${table.contentId} IS NOT NULL AND ${table.opportunityId} IS NULL) OR (${table.contentId} IS NULL AND ${table.opportunityId} IS NOT NULL))`
    ),
  ]
);

export const editorialReviews = pgTable(
  "editorial_reviews",
  {
    id: text("id").primaryKey(),
    contentId: text("content_id")
      .notNull()
      .references(() => contents.id, { onDelete: "cascade" }),
    roundNumber: integer("round_number").notNull(),
    writerUserId: text("writer_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    reviewerUserId: text("reviewer_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    publishedByUserId: text("published_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull(), // submitted | in_review | revision_requested | approved | published | archived
    writerNote: text("writer_note"),
    feedback: text("feedback"),
    internalNotes: text("internal_notes"),
    submittedAt: timestamp("submitted_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    reviewStartedAt: timestamp("review_started_at", { withTimezone: true }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("editorial_reviews_content_round_uniq").on(
      table.contentId,
      table.roundNumber
    ),
    index("editorial_reviews_content_created_idx").on(
      table.contentId,
      table.createdAt
    ),
    index("editorial_reviews_status_updated_idx").on(
      table.status,
      table.updatedAt
    ),
    index("editorial_reviews_reviewer_status_idx").on(
      table.reviewerUserId,
      table.status
    ),
    index("editorial_reviews_writer_status_idx").on(
      table.writerUserId,
      table.status
    ),
    check("editorial_reviews_round_positive_chk", sql`${table.roundNumber} >= 1`),
    check(
      "editorial_reviews_status_chk",
      sql`${table.status} IN ('submitted', 'in_review', 'revision_requested', 'approved', 'published', 'archived')`
    ),
  ]
);
