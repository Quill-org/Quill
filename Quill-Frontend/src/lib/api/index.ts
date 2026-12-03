export {
  apiClient,
  apiRequest,
  createApiClient,
  DEFAULT_API_TIMEOUT_MS,
  type ApiClientConfig,
  type ApiMethodOptions,
  type ApiRequestOptions,
  type HttpMethod,
  type NextFetchOptions,
} from "./client.ts";
export {
  ApiError,
  defaultCodeForHttpStatus,
  defaultMessageForHttpStatus,
  isApiError,
  type ApiErrorCode,
  type ApiErrorInit,
} from "./errors.ts";
export {
  buildApiUrl,
  serializeQueryParams,
  type BuildApiUrlOptions,
  type QueryParamPrimitive,
  type QueryParams,
  type QueryParamValue,
} from "./query.ts";
export {
  mapBackendArticleToFrontend,
  mapBackendHomepageToFrontend,
  mapBackendOpportunityToFrontend,
  toSafeHomepageErrorMessage,
  validateBackendHomepagePayload,
  type BackendArticle,
  type BackendAuthorSummary,
  type BackendCategorySummary,
  type BackendHomepageResponse,
  type BackendOpportunity,
} from "./homepage-mapper.ts";
export {
  mapBackendArticleDetailPayload,
  mapBackendArticleDetailToFrontend,
  toSafeArticleErrorMessage,
} from "./article-mapper.ts";
export {
  isValidEmailAddress,
  mapBackendContactResponse,
  mapBackendNewsletterResponse,
  toSafeContactErrorMessage,
  toSafeNewsletterErrorMessage,
  validateContactInput,
  validateNewsletterInput,
  type ContactFieldErrors,
  type ValidationOutcome,
} from "./contact-newsletter.ts";
export {
  mapBackendDiscoverToFrontend,
  toSafeDiscoverErrorMessage,
  validateBackendDiscoverPayloads,
  type BackendDiscoverPayloads,
} from "./discover-mapper.ts";
export {
  mapBackendGuidesResponseToFrontend,
  toSafeGuidesErrorMessage,
  validateBackendGuidesPayload,
  type BackendGuidesPaginatedResponse,
  type MappedGuidesCollection,
} from "./guides-mapper.ts";
export {
  mapBackendNewsResponseToFrontend,
  toSafeNewsErrorMessage,
  validateBackendNewsPayload,
  type BackendNewsPaginatedResponse,
  type BackendPaginationMeta,
  type MappedNewsCollection,
} from "./news-mapper.ts";
export {
  mapBackendOpportunitiesResponseToFrontend,
  mapBackendOpportunityDetailPayload,
  mapBackendOpportunityDetailToFrontend,
  toSafeOpportunityErrorMessage,
  validateBackendOpportunitiesPayload,
  type MappedOpportunitiesCollection,
} from "./opportunities-mapper.ts";
export {
  parseApiResponse,
  type ApiErrorEnvelope,
  type ApiSuccessEnvelope,
} from "./response.ts";
export {
  mapBackendSearchResponseToFrontend,
  toSafeSearchErrorMessage,
  validateBackendSearchPayload,
  type BackendSearchPayload,
} from "./search-mapper.ts";
export {
  mapBackendTaxonomyToFrontend,
  mapBackendCategoriesToFrontend,
  mapBackendTagsToFrontend,
  toSafeTaxonomyErrorMessage,
} from "./taxonomy-mapper.ts";
export {
  confirmNewsletterSubscription,
  unsubscribeNewsletter,
  validateNewsletterToken,
  toSafeNewsletterTokenActionErrorMessage,
  type NewsletterTokenAction,
  type NewsletterTokenActionResult,
} from "./newsletter-tokens.ts";
