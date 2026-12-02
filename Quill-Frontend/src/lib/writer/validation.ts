import { isSafeMarkdownUrl } from "../markdown.ts";
import type {
  CreateWriterDraftInput,
  UpdateWriterDraftInput,
  UpdateWriterProfileInput,
  WriterContentType,
  WriterDraftStatus,
  WriterSubmitDraftInput,
} from "../../types/writer.ts";

export const WRITER_CONTENT_TYPES: readonly WriterContentType[] = [
  "article",
  "news",
  "guide",
  "discover",
] as const;

export const WRITER_DRAFT_STATUSES: readonly WriterDraftStatus[] = [
  "draft",
  "submitted",
  "in_review",
  "revision_requested",
  "approved",
  "published",
  "archived",
  "review",
] as const;

export function isWriterEditableStatus(status: unknown): boolean {
  return status === "draft" || status === "revision_requested";
}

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

export const MAX_DRAFT_BODY_LENGTH = 100_000;
export const SLUG_PATTERN = /^[a-z0-9-]+$/;

export type WriterDraftFieldErrors = Partial<
  Record<
    | "title"
    | "slug"
    | "contentType"
    | "summary"
    | "bodyMarkdown"
    | "coverImageUrl"
    | "coverImageAlt"
    | "categoryId"
    | "region"
    | "sourceName"
    | "sourceUrl"
    | "topics"
    | "tagIds"
    | "seoTitle"
    | "seoDescription",
    string
  >
>;

export type WriterProfileFieldErrors = Partial<
  Record<"name" | "slug" | "roleTitle" | "bio" | "avatarUrl", string>
>;

export function isValidWriterContentType(
  value: unknown
): value is WriterContentType {
  return (
    typeof value === "string" &&
    (WRITER_CONTENT_TYPES as readonly string[]).includes(value)
  );
}

export function isValidWriterDraftStatus(
  value: unknown
): value is WriterDraftStatus {
  return (
    typeof value === "string" &&
    (WRITER_DRAFT_STATUSES as readonly string[]).includes(value)
  );
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function deriveDraftSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 220);
}

function stripMarkdownCodeBlocks(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/~~~[\s\S]*?~~~/g, " ")
    .replace(/`[^`\n]+`/g, " ");
}

function extractMarkdownLinkTargets(prose: string): string[] {
  const targets: string[] = [];

  const inlinePattern = /!?\[[^\]]*\]\(([^)]+)\)/g;
  for (const match of prose.matchAll(inlinePattern)) {
    const inner = match[1].trim();
    if (!inner) {
      targets.push("");
      continue;
    }
    if (inner.startsWith("<")) {
      const closingAngle = inner.indexOf(">");
      if (closingAngle !== -1) {
        targets.push(inner.slice(1, closingAngle).trim());
        continue;
      }
    }
    const firstToken = inner.split(/\s+/)[0] ?? "";
    targets.push(firstToken);
  }

  const refPattern = /^\s*\[[^\]]+\]:\s*<?([^\s>\n]+)>?/gm;
  for (const match of prose.matchAll(refPattern)) {
    targets.push(match[1].trim());
  }

  const autolinkPattern = /<([a-zA-Z][a-zA-Z0-9+.-]*:[^>\s\n]+)>/g;
  for (const match of prose.matchAll(autolinkPattern)) {
    targets.push(match[1].trim());
  }

  return targets;
}

function containsRawHtml(prose: string): boolean {
  if (/<!--[\s\S]*?-->/.test(prose)) return true;

  const withoutSafeAutolinks = prose.replace(
    /<(?:https?:\/\/|mailto:)[^>\s\n]+>/gi,
    " "
  );

  return /<\/?[a-zA-Z][a-zA-Z0-9-]*(?:[\s/>]|$)/.test(withoutSafeAutolinks);
}

export function validateSafeMarkdownClient(markdown: string): {
  valid: boolean;
  issue?: string;
} {
  const prose = stripMarkdownCodeBlocks(markdown);

  if (containsRawHtml(prose)) {
    return {
      valid: false,
      issue: "Raw HTML tags and HTML comments are not allowed in Markdown content.",
    };
  }

  const targets = extractMarkdownLinkTargets(prose);
  for (const target of targets) {
    if (!isSafeMarkdownUrl(target)) {
      return {
        valid: false,
        issue:
          "Markdown links and images must use http:, https:, mailto:, or safe relative paths.",
      };
    }
  }

  return { valid: true };
}

function normalizeOptionalText(
  value: string | null | undefined
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function assertNoForbiddenFields(
  input: unknown,
  forbiddenKeys: readonly string[]
): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return null;
  }
  const forbidden = new Set<string>(forbiddenKeys);
  const found = Object.keys(input).filter((key) => forbidden.has(key));
  if (found.length === 0) return null;
  return `Unsupported fields were included: ${found.join(", ")}.`;
}

export function validateWriterDraftCreateInput(
  input: CreateWriterDraftInput
): {
  valid: boolean;
  message?: string;
  fieldErrors: WriterDraftFieldErrors;
  data?: CreateWriterDraftInput;
} {
  const forbiddenMsg = assertNoForbiddenFields(
    input,
    FORBIDDEN_WRITER_DRAFT_FIELDS
  );
  if (forbiddenMsg) {
    return { valid: false, message: forbiddenMsg, fieldErrors: {} };
  }

  const fieldErrors: WriterDraftFieldErrors = {};

  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (title.length < 3 || title.length > 220) {
    fieldErrors.title = "Title must be between 3 and 220 characters.";
  }

  const slug =
    typeof input.slug === "string" && input.slug.trim().length > 0
      ? input.slug.trim()
      : undefined;
  if (slug !== undefined) {
    if (slug.length < 2 || slug.length > 220 || !SLUG_PATTERN.test(slug)) {
      fieldErrors.slug =
        "Slug must be 2 to 220 characters of lowercase letters, numbers, and hyphens.";
    }
  }

  if (!isValidWriterContentType(input.contentType)) {
    fieldErrors.contentType =
      "Content type must be article, news, guide, or discover.";
  }

  const summary = typeof input.summary === "string" ? input.summary.trim() : "";
  if (summary.length < 10 || summary.length > 600) {
    fieldErrors.summary = "Summary must be between 10 and 600 characters.";
  }

  const bodyMarkdown =
    typeof input.bodyMarkdown === "string" ? input.bodyMarkdown.trim() : "";
  if (bodyMarkdown.length < 20 || bodyMarkdown.length > MAX_DRAFT_BODY_LENGTH) {
    fieldErrors.bodyMarkdown = `Body content must be between 20 and ${MAX_DRAFT_BODY_LENGTH.toLocaleString()} characters.`;
  } else {
    const mdCheck = validateSafeMarkdownClient(bodyMarkdown);
    if (!mdCheck.valid) {
      fieldErrors.bodyMarkdown = mdCheck.issue;
    }
  }

  const coverImageUrl = normalizeOptionalText(input.coverImageUrl);
  if (coverImageUrl && (coverImageUrl.length > 2048 || !isSafeHttpUrl(coverImageUrl))) {
    fieldErrors.coverImageUrl = "Cover image URL must use http:// or https://.";
  }

  const coverImageAlt = normalizeOptionalText(input.coverImageAlt);
  if (coverImageAlt && coverImageAlt.length > 240) {
    fieldErrors.coverImageAlt = "Image alt text must not exceed 240 characters.";
  }

  const categoryId = normalizeOptionalText(input.categoryId);
  if (categoryId && categoryId.length > 120) {
    fieldErrors.categoryId = "Category identifier is too long.";
  }

  const region = normalizeOptionalText(input.region);
  if (region && region.length > 100) {
    fieldErrors.region = "Region must not exceed 100 characters.";
  }

  const sourceName = normalizeOptionalText(input.sourceName);
  if (sourceName && sourceName.length > 160) {
    fieldErrors.sourceName = "Source name must not exceed 160 characters.";
  }

  const sourceUrl = normalizeOptionalText(input.sourceUrl);
  if (sourceUrl && (sourceUrl.length > 2048 || !isSafeHttpUrl(sourceUrl))) {
    fieldErrors.sourceUrl = "Source URL must use http:// or https://.";
  }

  const seoTitle = normalizeOptionalText(input.seoTitle);
  if (seoTitle && seoTitle.length > 160) {
    fieldErrors.seoTitle = "SEO title must not exceed 160 characters.";
  }

  const seoDescription = normalizeOptionalText(input.seoDescription);
  if (seoDescription && seoDescription.length > 320) {
    fieldErrors.seoDescription = "SEO description must not exceed 320 characters.";
  }

  const topics = Array.isArray(input.topics)
    ? input.topics.map((item) => item.trim()).filter(Boolean)
    : [];
  if (topics.length > 12 || topics.some((t) => t.length > 60)) {
    fieldErrors.topics = "Up to 12 topics are allowed (max 60 characters each).";
  }

  const tagIds = Array.isArray(input.tagIds)
    ? Array.from(new Set(input.tagIds.map((item) => item.trim()).filter(Boolean)))
    : [];
  if (tagIds.length > 15 || tagIds.some((id) => id.length > 120)) {
    fieldErrors.tagIds = "Up to 15 tags are allowed.";
  }

  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return {
      valid: false,
      message: firstError,
      fieldErrors,
    };
  }

  return {
    valid: true,
    fieldErrors: {},
    data: {
      title,
      ...(slug ? { slug } : {}),
      contentType: input.contentType,
      summary,
      bodyMarkdown,
      ...(coverImageUrl !== undefined ? { coverImageUrl } : {}),
      ...(coverImageAlt !== undefined ? { coverImageAlt } : {}),
      ...(categoryId !== undefined ? { categoryId } : {}),
      ...(region !== undefined ? { region } : {}),
      ...(sourceName !== undefined ? { sourceName } : {}),
      ...(sourceUrl !== undefined ? { sourceUrl } : {}),
      topics,
      tagIds,
      ...(seoTitle !== undefined ? { seoTitle } : {}),
      ...(seoDescription !== undefined ? { seoDescription } : {}),
    },
  };
}

export function validateWriterDraftUpdateInput(
  input: UpdateWriterDraftInput
): {
  valid: boolean;
  message?: string;
  fieldErrors: WriterDraftFieldErrors;
  data?: UpdateWriterDraftInput;
} {
  const forbiddenMsg = assertNoForbiddenFields(
    input,
    FORBIDDEN_WRITER_DRAFT_FIELDS
  );
  if (forbiddenMsg) {
    return { valid: false, message: forbiddenMsg, fieldErrors: {} };
  }

  const fieldErrors: WriterDraftFieldErrors = {};
  const payload: UpdateWriterDraftInput = {};

  if (input.title !== undefined) {
    const title = typeof input.title === "string" ? input.title.trim() : "";
    if (title.length < 3 || title.length > 220) {
      fieldErrors.title = "Title must be between 3 and 220 characters.";
    } else {
      payload.title = title;
    }
  }

  if (input.slug !== undefined) {
    const slug = typeof input.slug === "string" ? input.slug.trim() : "";
    if (!slug) {
      payload.slug = undefined;
    } else if (
      slug.length < 2 ||
      slug.length > 220 ||
      !SLUG_PATTERN.test(slug)
    ) {
      fieldErrors.slug =
        "Slug must be 2 to 220 characters of lowercase letters, numbers, and hyphens.";
    } else {
      payload.slug = slug;
    }
  }

  if (input.contentType !== undefined) {
    if (!isValidWriterContentType(input.contentType)) {
      fieldErrors.contentType =
        "Content type must be article, news, guide, or discover.";
    } else {
      payload.contentType = input.contentType;
    }
  }

  if (input.summary !== undefined) {
    const summary = typeof input.summary === "string" ? input.summary.trim() : "";
    if (summary.length < 10 || summary.length > 600) {
      fieldErrors.summary = "Summary must be between 10 and 600 characters.";
    } else {
      payload.summary = summary;
    }
  }

  if (input.bodyMarkdown !== undefined) {
    const bodyMarkdown =
      typeof input.bodyMarkdown === "string" ? input.bodyMarkdown.trim() : "";
    if (
      bodyMarkdown.length < 20 ||
      bodyMarkdown.length > MAX_DRAFT_BODY_LENGTH
    ) {
      fieldErrors.bodyMarkdown = `Body content must be between 20 and ${MAX_DRAFT_BODY_LENGTH.toLocaleString()} characters.`;
    } else {
      const mdCheck = validateSafeMarkdownClient(bodyMarkdown);
      if (!mdCheck.valid) {
        fieldErrors.bodyMarkdown = mdCheck.issue;
      } else {
        payload.bodyMarkdown = bodyMarkdown;
      }
    }
  }

  if (input.coverImageUrl !== undefined) {
    const coverImageUrl = normalizeOptionalText(input.coverImageUrl);
    if (
      coverImageUrl &&
      (coverImageUrl.length > 2048 || !isSafeHttpUrl(coverImageUrl))
    ) {
      fieldErrors.coverImageUrl = "Cover image URL must use http:// or https://.";
    } else {
      payload.coverImageUrl = coverImageUrl ?? null;
    }
  }

  if (input.coverImageAlt !== undefined) {
    const coverImageAlt = normalizeOptionalText(input.coverImageAlt);
    if (coverImageAlt && coverImageAlt.length > 240) {
      fieldErrors.coverImageAlt =
        "Image alt text must not exceed 240 characters.";
    } else {
      payload.coverImageAlt = coverImageAlt ?? null;
    }
  }

  if (input.categoryId !== undefined) {
    const categoryId = normalizeOptionalText(input.categoryId);
    if (categoryId && categoryId.length > 120) {
      fieldErrors.categoryId = "Category identifier is too long.";
    } else {
      payload.categoryId = categoryId ?? null;
    }
  }

  if (input.region !== undefined) {
    const region = normalizeOptionalText(input.region);
    if (region && region.length > 100) {
      fieldErrors.region = "Region must not exceed 100 characters.";
    } else {
      payload.region = region ?? null;
    }
  }

  if (input.sourceName !== undefined) {
    const sourceName = normalizeOptionalText(input.sourceName);
    if (sourceName && sourceName.length > 160) {
      fieldErrors.sourceName = "Source name must not exceed 160 characters.";
    } else {
      payload.sourceName = sourceName ?? null;
    }
  }

  if (input.sourceUrl !== undefined) {
    const sourceUrl = normalizeOptionalText(input.sourceUrl);
    if (sourceUrl && (sourceUrl.length > 2048 || !isSafeHttpUrl(sourceUrl))) {
      fieldErrors.sourceUrl = "Source URL must use http:// or https://.";
    } else {
      payload.sourceUrl = sourceUrl ?? null;
    }
  }

  if (input.topics !== undefined) {
    const topics = Array.isArray(input.topics)
      ? input.topics.map((item) => item.trim()).filter(Boolean)
      : [];
    if (topics.length > 12 || topics.some((t) => t.length > 60)) {
      fieldErrors.topics = "Up to 12 topics are allowed (max 60 characters each).";
    } else {
      payload.topics = topics;
    }
  }

  if (input.tagIds !== undefined) {
    const tagIds = Array.isArray(input.tagIds)
      ? Array.from(
          new Set(input.tagIds.map((item) => item.trim()).filter(Boolean))
        )
      : [];
    if (tagIds.length > 15 || tagIds.some((id) => id.length > 120)) {
      fieldErrors.tagIds = "Up to 15 tags are allowed.";
    } else {
      payload.tagIds = tagIds;
    }
  }

  if (input.seoTitle !== undefined) {
    const seoTitle = normalizeOptionalText(input.seoTitle);
    if (seoTitle && seoTitle.length > 160) {
      fieldErrors.seoTitle = "SEO title must not exceed 160 characters.";
    } else {
      payload.seoTitle = seoTitle ?? null;
    }
  }

  if (input.seoDescription !== undefined) {
    const seoDescription = normalizeOptionalText(input.seoDescription);
    if (seoDescription && seoDescription.length > 320) {
      fieldErrors.seoDescription =
        "SEO description must not exceed 320 characters.";
    } else {
      payload.seoDescription = seoDescription ?? null;
    }
  }

  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  if (Object.keys(payload).length === 0) {
    return {
      valid: false,
      message: "Provide at least one field to update the draft.",
      fieldErrors: {},
    };
  }

  return {
    valid: true,
    fieldErrors: {},
    data: payload,
  };
}

export function validateWriterProfileInput(
  input: UpdateWriterProfileInput
): {
  valid: boolean;
  message?: string;
  fieldErrors: WriterProfileFieldErrors;
  data?: UpdateWriterProfileInput;
} {
  const forbiddenMsg = assertNoForbiddenFields(
    input,
    FORBIDDEN_WRITER_PROFILE_FIELDS
  );
  if (forbiddenMsg) {
    return { valid: false, message: forbiddenMsg, fieldErrors: {} };
  }

  const fieldErrors: WriterProfileFieldErrors = {};
  const payload: UpdateWriterProfileInput = {};

  if (input.name !== undefined) {
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (name.length < 2 || name.length > 100) {
      fieldErrors.name = "Display name must be between 2 and 100 characters.";
    } else {
      payload.name = name;
    }
  }

  if (input.slug !== undefined) {
    const slug = typeof input.slug === "string" ? input.slug.trim() : "";
    if (slug.length < 2 || slug.length > 120 || !SLUG_PATTERN.test(slug)) {
      fieldErrors.slug =
        "Author slug must be 2 to 120 characters of lowercase letters, numbers, and hyphens.";
    } else {
      payload.slug = slug;
    }
  }

  if (input.roleTitle !== undefined) {
    const roleTitle = normalizeOptionalText(input.roleTitle);
    if (roleTitle && roleTitle.length > 120) {
      fieldErrors.roleTitle = "Role title must not exceed 120 characters.";
    } else {
      payload.roleTitle = roleTitle ?? null;
    }
  }

  if (input.bio !== undefined) {
    const bio = normalizeOptionalText(input.bio);
    if (bio && bio.length > 1000) {
      fieldErrors.bio = "Biography must not exceed 1000 characters.";
    } else {
      payload.bio = bio ?? null;
    }
  }

  if (input.avatarUrl !== undefined) {
    const avatarUrl = normalizeOptionalText(input.avatarUrl);
    if (avatarUrl && (avatarUrl.length > 2048 || !isSafeHttpUrl(avatarUrl))) {
      fieldErrors.avatarUrl = "Avatar URL must use http:// or https://.";
    } else {
      payload.avatarUrl = avatarUrl ?? null;
    }
  }

  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  if (Object.keys(payload).length === 0) {
    return {
      valid: false,
      message: "Provide at least one writer profile field to update.",
      fieldErrors: {},
    };
  }

  return {
    valid: true,
    fieldErrors: {},
    data: payload,
  };
}

export function validateWriterSubmissionNoteInput(
  input: WriterSubmitDraftInput = {}
): {
  valid: boolean;
  message?: string;
  data?: WriterSubmitDraftInput;
} {
  const forbiddenMsg = assertNoForbiddenFields(
    input,
    FORBIDDEN_WRITER_DRAFT_FIELDS
  );
  if (forbiddenMsg) {
    return { valid: false, message: forbiddenMsg };
  }

  const note = normalizeOptionalText(input.writerNote);
  if (note && note.length > 500) {
    return {
      valid: false,
      message: "Submission note must not exceed 500 characters.",
    };
  }

  return {
    valid: true,
    data: note ? { writerNote: note } : {},
  };
}
