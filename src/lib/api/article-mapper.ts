import type { Article, ArticleSource } from "../../types/content.ts";
import type { ArticleDetailData } from "../../types/service.ts";
import { ApiError } from "./errors.ts";
import {
  assertValidArticleRecord,
  mapBackendArticleToFrontend,
  type BackendArticle,
} from "./homepage-mapper.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatIsoDate(rawDate: string | null | undefined): string | undefined {
  if (!rawDate || typeof rawDate !== "string") return undefined;
  const trimmed = rawDate.trim();
  if (!trimmed) return undefined;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return undefined;
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(parsed));
}

function isSafeHttpUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function extractPublisherHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "External Reference";
  }
}

function mapBackendSources(rawSources: unknown): ArticleSource[] {
  if (!Array.isArray(rawSources)) return [];
  const mapped: ArticleSource[] = [];
  for (const item of rawSources) {
    if (!isRecord(item) || !isSafeHttpUrl(item.url)) continue;
    const title =
      typeof item.label === "string" && item.label.trim()
        ? item.label.trim()
        : extractPublisherHost(item.url);
    const supports =
      typeof item.keyword === "string" && item.keyword.trim()
        ? item.keyword.trim()
        : "Cited reference from editorial reporting.";
    mapped.push({
      title,
      publisher: extractPublisherHost(item.url),
      url: item.url.trim(),
      sourceType: "primary",
      supports,
    });
  }
  return mapped;
}

function mergeTopicsAndTags(raw: BackendArticle): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  if (Array.isArray(raw.topics)) {
    for (const topic of raw.topics) {
      if (typeof topic === "string" && topic.trim()) {
        const cleaned = topic.trim();
        const key = cleaned.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          out.push(cleaned);
        }
      }
    }
  }

  if (Array.isArray(raw.tags)) {
    for (const tag of raw.tags) {
      if (isRecord(tag) && typeof tag.name === "string" && tag.name.trim()) {
        const cleaned = tag.name.trim();
        const key = cleaned.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          out.push(cleaned);
        }
      }
    }
  }

  return out;
}

export function mapBackendArticleDetailToFrontend(raw: BackendArticle): Article {
  const base = mapBackendArticleToFrontend(raw);
  const bodyMarkdown =
    typeof raw.bodyMarkdown === "string" ? raw.bodyMarkdown.trim() : undefined;
  const sources = mapBackendSources(raw.sources);
  const updatedAt = formatIsoDate(raw.updatedAt);
  const topics = mergeTopicsAndTags(raw);

  return {
    ...base,
    topics: topics.length > 0 ? topics : base.topics,
    bodyMarkdown: bodyMarkdown || undefined,
    ...(updatedAt ? { updatedAt } : {}),
    ...(sources.length > 0 ? { sources } : {}),
  };
}

export function mapBackendArticleDetailPayload(
  rawPayload: unknown,
  requestUrl = "/api/v1/articles/:slug"
): ArticleDetailData {
  if (!isRecord(rawPayload)) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected article detail response format received from backend.",
      status: null,
      url: requestUrl,
    });
  }

  // Supports both `{ article, related }` (when ?includeRelated=1) and direct `PublicArticle`
  const hasRelatedEnvelope = "article" in rawPayload;
  const rawArticle = hasRelatedEnvelope ? rawPayload.article : rawPayload;
  const validArticle = assertValidArticleRecord(
    rawArticle,
    hasRelatedEnvelope ? "article" : "data",
    requestUrl
  );

  let related: Article[] = [];
  if (hasRelatedEnvelope && rawPayload.related !== undefined) {
    if (!Array.isArray(rawPayload.related)) {
      throw new ApiError({
        code: "INVALID_RESPONSE",
        message: "Unexpected article detail response: related must be an array.",
        status: null,
        url: requestUrl,
      });
    }
    related = rawPayload.related.map((entry, idx) =>
      mapBackendArticleDetailToFrontend(
        assertValidArticleRecord(entry, `related[${idx}]`, requestUrl)
      )
    );
  }

  return {
    article: mapBackendArticleDetailToFrontend(validArticle),
    related,
  };
}

export function toSafeArticleErrorMessage(error: {
  code?: string;
  message?: string;
}): string {
  switch (error.code) {
    case "CONFIGURATION_ERROR":
      return "The editorial API connection is not configured correctly yet. Please check the application configuration.";
    case "TIMEOUT_ERROR":
      return "This article took too long to load. Please try again in a moment.";
    case "NETWORK_ERROR":
      return "Unable to reach the editorial service right now. Please verify your connection and try again.";
    case "RATE_LIMITED":
      return "Too many requests were sent in a short period. Please pause briefly and try again.";
    case "INVALID_RESPONSE":
      return "The editorial service returned an unexpected article format.";
    default:
      return "This article could not be loaded right now. Please try again shortly.";
  }
}
