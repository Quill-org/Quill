export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "CONFIGURATION_ERROR"
  | "NETWORK_ERROR"
  | "TIMEOUT_ERROR"
  | "ABORTED"
  | "INVALID_RESPONSE"
  | "HTTP_ERROR"
  | (string & {});

export interface ApiErrorInit {
  message: string;
  code: ApiErrorCode;
  status?: number | null;
  details?: unknown;
  payload?: unknown;
  url: string;
  cause?: unknown;
}

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number | null;
  readonly details?: unknown;
  readonly payload?: unknown;
  readonly url: string;
  readonly isTimeout: boolean;
  readonly isNetworkError: boolean;
  readonly isRetryable: boolean;

  constructor(init: ApiErrorInit) {
    super(init.message, init.cause !== undefined ? { cause: init.cause } : undefined);
    this.name = "ApiError";
    this.code = init.code;
    this.status = init.status ?? null;
    this.details = init.details;
    this.payload = init.payload;
    this.url = init.url;
    this.isTimeout = init.code === "TIMEOUT_ERROR";
    this.isNetworkError = init.code === "NETWORK_ERROR";
    this.isRetryable =
      this.isTimeout ||
      this.isNetworkError ||
      init.code === "RATE_LIMITED" ||
      (this.status !== null && (this.status === 429 || this.status >= 500));
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

export function defaultCodeForHttpStatus(status: number): ApiErrorCode {
  switch (status) {
    case 400:
      return "VALIDATION_ERROR";
    case 401:
      return "UNAUTHORIZED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "NOT_FOUND";
    case 409:
      return "CONFLICT";
    case 429:
      return "RATE_LIMITED";
    default:
      return status >= 500 ? "INTERNAL_ERROR" : "HTTP_ERROR";
  }
}

export function defaultMessageForHttpStatus(status: number): string {
  switch (status) {
    case 400:
      return "The request parameters or payload were invalid.";
    case 401:
      return "Authentication is required to perform this action.";
    case 403:
      return "You do not have permission to perform this action.";
    case 404:
      return "The requested resource was not found.";
    case 409:
      return "A resource conflict occurred while processing the request.";
    case 429:
      return "Too many requests. Please wait a moment and try again.";
    default:
      return status >= 500
        ? "The server encountered an error while processing your request."
        : `Request failed with HTTP status ${status}.`;
  }
}
