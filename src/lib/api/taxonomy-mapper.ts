import type { AuthorProfile, Category, Tag } from "../../types/content.ts";
import type { TaxonomyData } from "../../types/service.ts";
import { ApiError } from "./errors.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertCategoryRecord(
  value: unknown,
  idx: number,
  requestUrl: string
): Category {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !value.id.trim() ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    typeof value.slug !== "string" ||
    !value.slug.trim()
  ) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: `Unexpected category structure received from backend (items[${idx}]).`,
      status: null,
      url: requestUrl,
    });
  }

  return {
    id: value.id.trim(),
    name: value.name.trim(),
    slug: value.slug.trim(),
    description:
      typeof value.description === "string" && value.description.trim()
        ? value.description.trim()
        : null,
    sectionScope:
      typeof value.sectionScope === "string" && value.sectionScope.trim()
        ? value.sectionScope.trim()
        : "all",
  };
}

function assertTagRecord(
  value: unknown,
  idx: number,
  requestUrl: string
): Tag {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !value.id.trim() ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    typeof value.slug !== "string" ||
    !value.slug.trim()
  ) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: `Unexpected tag structure received from backend (items[${idx}]).`,
      status: null,
      url: requestUrl,
    });
  }

  return {
    id: value.id.trim(),
    name: value.name.trim(),
    slug: value.slug.trim(),
  };
}

function assertAuthorRecord(
  value: unknown,
  idx: number,
  requestUrl: string
): AuthorProfile {
  if (
    !isRecord(value) ||
    typeof value.id !== "string" ||
    !value.id.trim() ||
    typeof value.name !== "string" ||
    !value.name.trim() ||
    typeof value.slug !== "string" ||
    !value.slug.trim()
  ) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: `Unexpected author structure received from backend (items[${idx}]).`,
      status: null,
      url: requestUrl,
    });
  }

  return {
    id: value.id.trim(),
    name: value.name.trim(),
    slug: value.slug.trim(),
    roleTitle:
      typeof value.roleTitle === "string" && value.roleTitle.trim()
        ? value.roleTitle.trim()
        : null,
    bio:
      typeof value.bio === "string" && value.bio.trim() ? value.bio.trim() : null,
    avatarUrl:
      typeof value.avatarUrl === "string" && value.avatarUrl.trim()
        ? value.avatarUrl.trim()
        : null,
  };
}

export function mapBackendCategoriesToFrontend(
  rawPayload: unknown,
  requestUrl = "/api/v1/taxonomy?kind=categories"
): Category[] {
  const list = Array.isArray(rawPayload)
    ? rawPayload
    : isRecord(rawPayload) && Array.isArray(rawPayload.categories)
    ? rawPayload.categories
    : null;

  if (!list) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected categories taxonomy response received from backend.",
      status: null,
      url: requestUrl,
    });
  }

  return list.map((item, idx) => assertCategoryRecord(item, idx, requestUrl));
}

export function mapBackendTagsToFrontend(
  rawPayload: unknown,
  requestUrl = "/api/v1/taxonomy?kind=tags"
): Tag[] {
  const list = Array.isArray(rawPayload)
    ? rawPayload
    : isRecord(rawPayload) && Array.isArray(rawPayload.tags)
    ? rawPayload.tags
    : null;

  if (!list) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected tags taxonomy response received from backend.",
      status: null,
      url: requestUrl,
    });
  }

  return list.map((item, idx) => assertTagRecord(item, idx, requestUrl));
}

export function mapBackendTaxonomyToFrontend(
  rawPayload: unknown,
  requestUrl = "/api/v1/taxonomy"
): TaxonomyData {
  if (
    !isRecord(rawPayload) ||
    !Array.isArray(rawPayload.categories) ||
    !Array.isArray(rawPayload.tags) ||
    !Array.isArray(rawPayload.authors)
  ) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected taxonomy response format received from backend.",
      status: null,
      url: requestUrl,
    });
  }

  return {
    categories: rawPayload.categories.map((item, idx) =>
      assertCategoryRecord(item, idx, requestUrl)
    ),
    tags: rawPayload.tags.map((item, idx) =>
      assertTagRecord(item, idx, requestUrl)
    ),
    authors: rawPayload.authors.map((item, idx) =>
      assertAuthorRecord(item, idx, requestUrl)
    ),
  };
}

export function toSafeTaxonomyErrorMessage(error: {
  code?: string;
  message?: string;
}): string {
  switch (error.code) {
    case "CONFIGURATION_ERROR":
      return "The editorial API connection is not configured correctly yet.";
    case "TIMEOUT_ERROR":
      return "Taxonomy data took too long to load. Please try again shortly.";
    case "NETWORK_ERROR":
      return "Unable to reach the taxonomy service right now.";
    case "INVALID_RESPONSE":
      return "The taxonomy service returned an unexpected response format.";
    default:
      return "Taxonomy data could not be loaded right now.";
  }
}
