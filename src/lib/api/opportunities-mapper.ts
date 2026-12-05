import type { Opportunity } from "../../types/content.ts";
import { ApiError } from "./errors.ts";
import {
  assertValidOpportunityRecord,
  mapBackendOpportunityToFrontend,
  validateBackendPaginatedOpportunities,
  type BackendOpportunity,
  type BackendPaginatedOpportunitiesResponse,
  type BackendPaginationMeta,
} from "./homepage-mapper.ts";

export interface MappedOpportunitiesCollection {
  items: Opportunity[];
  pagination: BackendPaginationMeta;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

function extractChecklistItems(markdown: string | null | undefined): string[] {
  if (!markdown || typeof markdown !== "string") return [];
  return markdown
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
    .map((line) =>
      line
        .replace(/^[-*+]\s+\[[ xX]\]\s+/, "")
        .replace(/^[-*+]\s+/, "")
        .replace(/^\d+[.)]\s+/, "")
        .trim()
    )
    .filter(Boolean);
}

function extractOverviewParagraphs(
  markdown: string | null | undefined,
  summary: string
): string[] {
  if (typeof markdown === "string" && markdown.trim()) {
    return markdown
      .replace(/\r\n?/g, "\n")
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .filter(Boolean);
  }
  return summary ? [summary] : [];
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

export function mapBackendOpportunityDetailToFrontend(
  raw: BackendOpportunity
): Opportunity {
  const base = mapBackendOpportunityToFrontend(raw);

  const countries = stringList(raw.eligibleCountries);
  const regions = stringList(raw.eligibleRegions);
  const eligibilityFromRegions =
    countries.length > 0
      ? countries.join(", ")
      : regions.length > 0
      ? regions.join(", ")
      : "";

  const eligibility =
    typeof raw.eligibilityMarkdown === "string" && raw.eligibilityMarkdown.trim()
      ? raw.eligibilityMarkdown.trim()
      : eligibilityFromRegions;

  const descriptionMarkdown =
    typeof raw.descriptionMarkdown === "string" && raw.descriptionMarkdown.trim()
      ? raw.descriptionMarkdown.trim()
      : undefined;

  const benefitsMarkdown =
    typeof raw.benefitsMarkdown === "string" && raw.benefitsMarkdown.trim()
      ? raw.benefitsMarkdown.trim()
      : undefined;

  const details = extractOverviewParagraphs(descriptionMarkdown, base.summary);
  const applicationChecklist = extractChecklistItems(raw.requirementsMarkdown);
  const sourceUrl = isSafeHttpUrl(raw.sourceUrl) ? raw.sourceUrl.trim() : undefined;

  return {
    ...base,
    eligibility,
    details,
    applicationChecklist,
    ...(descriptionMarkdown ? { descriptionMarkdown } : {}),
    ...(benefitsMarkdown ? { benefitsMarkdown } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
    ...(typeof raw.workMode === "string" && raw.workMode.trim()
      ? { workMode: raw.workMode.trim() }
      : {}),
    ...(typeof raw.duration === "string" && raw.duration.trim()
      ? { duration: raw.duration.trim() }
      : {}),
  };
}

export function validateBackendOpportunitiesPayload(
  raw: unknown,
  requestUrl = "/api/v1/opportunities"
): BackendPaginatedOpportunitiesResponse {
  return validateBackendPaginatedOpportunities(raw, "opportunities", requestUrl);
}

export function mapBackendOpportunitiesResponseToFrontend(
  rawPayload: unknown,
  requestUrl = "/api/v1/opportunities"
): MappedOpportunitiesCollection {
  const valid = validateBackendOpportunitiesPayload(rawPayload, requestUrl);
  return {
    items: valid.items.map(mapBackendOpportunityDetailToFrontend),
    pagination: valid.pagination,
  };
}

export function mapBackendOpportunityDetailPayload(
  rawPayload: unknown,
  requestUrl = "/api/v1/opportunities/:slug"
): Opportunity {
  if (!isRecord(rawPayload)) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected opportunity detail response format received from backend.",
      status: null,
      url: requestUrl,
    });
  }

  const candidate =
    "opportunity" in rawPayload ? rawPayload.opportunity : rawPayload;
  const valid = assertValidOpportunityRecord(
    candidate,
    "opportunity detail response",
    requestUrl
  );

  return mapBackendOpportunityDetailToFrontend(valid);
}

/**
 * Produces a visitor-safe error message for Opportunities API failures without
 * exposing internal stack traces, URLs, credentials, or raw server details.
 */
export function toSafeOpportunityErrorMessage(error: {
  code?: string;
  message?: string;
}): string {
  switch (error.code) {
    case "CONFIGURATION_ERROR":
      return "The editorial API connection is not configured correctly yet. Please check the application configuration.";
    case "TIMEOUT_ERROR":
      return "The opportunities directory took too long to respond. Please try again in a moment.";
    case "NETWORK_ERROR":
      return "Unable to reach the opportunities directory right now. Please check your connection and try again.";
    case "RATE_LIMITED":
      return "Too many requests were sent in a short period. Please pause briefly and try again.";
    case "INVALID_RESPONSE":
      return "The opportunities directory returned an unexpected response format.";
    default:
      return "Opportunities could not be loaded right now. Please try again shortly.";
  }
}
