import { ApiError } from "./errors.ts";
import {
  buildApiUrl,
  type BuildApiUrlOptions,
  type QueryParams,
} from "./query.ts";
import { parseApiResponse } from "./response.ts";

export const DEFAULT_API_TIMEOUT_MS = 10_000;

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface NextFetchOptions {
  revalidate?: number | false;
  tags?: string[];
}

export interface ApiRequestOptions<TBody = unknown> {
  method?: HttpMethod;
  params?: QueryParams;
  body?: TBody;
  headers?: HeadersInit;
  timeoutMs?: number;
  credentials?: RequestCredentials;
  signal?: AbortSignal;
  baseUrl?: string;
  versionPrefix?: string;
  cache?: RequestCache;
  next?: NextFetchOptions;
  fetchImpl?: typeof fetch;
}

export type ApiMethodOptions = Omit<ApiRequestOptions<never>, "method" | "body">;

export interface ApiClientConfig {
  baseUrl?: string;
  versionPrefix?: string;
  timeoutMs?: number;
  credentials?: RequestCredentials;
  headers?: HeadersInit;
  fetchImpl?: typeof fetch;
}

function isRawBodyInit(value: unknown): value is BodyInit {
  if (typeof value === "string") return true;
  if (typeof FormData !== "undefined" && value instanceof FormData) return true;
  if (typeof URLSearchParams !== "undefined" && value instanceof URLSearchParams) {
    return true;
  }
  if (typeof Blob !== "undefined" && value instanceof Blob) return true;
  if (typeof ArrayBuffer !== "undefined" && value instanceof ArrayBuffer) {
    return true;
  }
  if (ArrayBuffer.isView(value)) return true;
  if (typeof ReadableStream !== "undefined" && value instanceof ReadableStream) {
    return true;
  }
  return false;
}

function prepareHeadersAndBody(
  baseHeaders: HeadersInit | undefined,
  overrideHeaders: HeadersInit | undefined,
  method: HttpMethod,
  rawBody: unknown
): { headers: Headers; body: BodyInit | undefined } {
  const headers = new Headers(baseHeaders);
  if (overrideHeaders) {
    const extra = new Headers(overrideHeaders);
    extra.forEach((value, key) => {
      headers.set(key, value);
    });
  }

  if (!headers.has("Accept")) {
    headers.set("Accept", "application/json");
  }

  if (rawBody === undefined || method === "GET") {
    return { headers, body: undefined };
  }

  if (isRawBodyInit(rawBody)) {
    return { headers, body: rawBody };
  }

  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  return {
    headers,
    body: JSON.stringify(rawBody),
  };
}

function resolveTimeoutMs(rawTimeout: number | undefined, requestUrl: string): number {
  if (rawTimeout === undefined) return DEFAULT_API_TIMEOUT_MS;
  if (!Number.isFinite(rawTimeout) || rawTimeout <= 0) {
    throw new ApiError({
      code: "VALIDATION_ERROR",
      message: "Request timeoutMs must be a positive finite number.",
      status: null,
      url: requestUrl,
    });
  }
  return rawTimeout;
}

function isAbortException(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "AbortError") {
    return true;
  }
  return error instanceof Error && error.name === "AbortError";
}

/**
 * Executes an HTTP request against the configured Quill backend with:
 * - Centralized URL construction (`NEXT_PUBLIC_QUILL_API_URL`)
 * - Request timeout management (`AbortController` cleanup)
 * - Safe JSON/non-JSON/204 response parsing and `{ ok, data }` envelope extraction
 * - Credentials support (`include` by default for future session cookies)
 */
export async function apiRequest<TResponse, TBody = unknown>(
  path: string,
  options: ApiRequestOptions<TBody> = {}
): Promise<TResponse> {
  const urlOptions: BuildApiUrlOptions = {
    baseUrl: options.baseUrl,
    versionPrefix: options.versionPrefix,
  };
  const resolvedUrl = buildApiUrl(path, options.params, urlOptions);
  let requestUrl = resolvedUrl;
  if (
    typeof window !== "undefined" &&
    !options.fetchImpl &&
    options.baseUrl === undefined
  ) {
    try {
      const parsedRequest = new URL(resolvedUrl);
      requestUrl = `${parsedRequest.pathname}${parsedRequest.search}`;
    } catch {
      requestUrl = resolvedUrl;
    }
  }
  const method: HttpMethod = options.method ?? "GET";
  const timeoutMs = resolveTimeoutMs(options.timeoutMs, requestUrl);

  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== "function") {
    throw new ApiError({
      code: "CONFIGURATION_ERROR",
      message: "No fetch implementation is available in the current runtime.",
      status: null,
      url: requestUrl,
    });
  }

  const externalSignal = options.signal;
  if (externalSignal?.aborted) {
    throw new ApiError({
      code: "ABORTED",
      message: "Request was aborted before execution.",
      status: null,
      url: requestUrl,
      cause: externalSignal.reason,
    });
  }

  const { headers, body } = prepareHeadersAndBody(
    undefined,
    options.headers,
    method,
    options.body
  );

  const controller = new AbortController();
  let timedOut = false;

  const timeoutHandle = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const fetchInit: RequestInit & { next?: NextFetchOptions } = {
      method,
      headers,
      body,
      credentials: options.credentials ?? "include",
      signal: controller.signal,
      ...(options.cache !== undefined ? { cache: options.cache } : {}),
      ...(options.next !== undefined ? { next: options.next } : {}),
    };

    const response = await fetchFn(requestUrl, fetchInit);
    return await parseApiResponse<TResponse>(response, requestUrl);
  } catch (err) {
    if (timedOut) {
      throw new ApiError({
        code: "TIMEOUT_ERROR",
        message: `Request timed out after ${timeoutMs}ms.`,
        status: null,
        url: requestUrl,
        cause: err,
      });
    }
    if (externalSignal?.aborted) {
      throw new ApiError({
        code: "ABORTED",
        message: "Request was aborted.",
        status: null,
        url: requestUrl,
        cause: err,
      });
    }
    if (err instanceof ApiError) {
      throw err;
    }
    if (isAbortException(err)) {
      throw new ApiError({
        code: "ABORTED",
        message: "Request was aborted.",
        status: null,
        url: requestUrl,
        cause: err,
      });
    }
    throw new ApiError({
      code: "NETWORK_ERROR",
      message: "Unable to reach the Quill API server. Please check your connection.",
      status: null,
      url: requestUrl,
      cause: err,
    });
  } finally {
    clearTimeout(timeoutHandle);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

export function createApiClient(defaults: ApiClientConfig = {}) {
  function mergeHeaders(override?: HeadersInit): Headers | undefined {
    if (!defaults.headers && !override) return undefined;
    const merged = new Headers(defaults.headers);
    if (override) {
      new Headers(override).forEach((value, key) => {
        merged.set(key, value);
      });
    }
    return merged;
  }

  function request<TResponse, TBody = unknown>(
    path: string,
    options: ApiRequestOptions<TBody> = {}
  ): Promise<TResponse> {
    return apiRequest<TResponse, TBody>(path, {
      ...options,
      baseUrl: options.baseUrl ?? defaults.baseUrl,
      versionPrefix: options.versionPrefix ?? defaults.versionPrefix,
      timeoutMs: options.timeoutMs ?? defaults.timeoutMs,
      credentials: options.credentials ?? defaults.credentials,
      headers: mergeHeaders(options.headers),
      fetchImpl: options.fetchImpl ?? defaults.fetchImpl,
    });
  }

  return {
    request,
    get<TResponse>(path: string, options?: ApiMethodOptions) {
      return request<TResponse>(path, { ...options, method: "GET" });
    },
    post<TResponse, TBody = unknown>(
      path: string,
      body?: TBody,
      options?: ApiMethodOptions
    ) {
      return request<TResponse, TBody>(path, { ...options, method: "POST", body });
    },
    put<TResponse, TBody = unknown>(
      path: string,
      body?: TBody,
      options?: ApiMethodOptions
    ) {
      return request<TResponse, TBody>(path, { ...options, method: "PUT", body });
    },
    patch<TResponse, TBody = unknown>(
      path: string,
      body?: TBody,
      options?: ApiMethodOptions
    ) {
      return request<TResponse, TBody>(path, { ...options, method: "PATCH", body });
    },
    delete<TResponse>(path: string, options?: ApiMethodOptions) {
      return request<TResponse>(path, { ...options, method: "DELETE" });
    },
  };
}

export const apiClient = createApiClient();
