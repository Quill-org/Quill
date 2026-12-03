export type AsyncStatus = "idle" | "loading" | "success" | "error";

export interface ServiceError {
  code:
    | "NOT_FOUND"
    | "VALIDATION_ERROR"
    | "UNAUTHORIZED"
    | "FORBIDDEN"
    | "CONFLICT"
    | "RATE_LIMITED"
    | "SERVICE_UNAVAILABLE"
    | "INTERNAL_ERROR";
  message: string;
  details?: unknown;
}

export type ServiceResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ServiceError };

export interface AsyncViewState<T> {
  status: AsyncStatus;
  data: T | null;
  error: ServiceError | null;
}

export class ContentServiceError extends Error {
  readonly code: ServiceError["code"];
  readonly details?: unknown;

  constructor(
    code: ServiceError["code"],
    message: string,
    details?: unknown
  ) {
    super(message);
    this.name = "ContentServiceError";
    this.code = code;
    this.details = details;
  }
}

export function toServiceError(err: unknown): ServiceError {
  if (err instanceof ContentServiceError) {
    return {
      code: err.code,
      message: err.message,
      details: err.details,
    };
  }
  if (err instanceof Error) {
    return {
      code: "INTERNAL_ERROR",
      message: err.message,
    };
  }
  return {
    code: "INTERNAL_ERROR",
    message: "An unexpected error occurred.",
  };
}

export async function runServiceResult<T>(
  fn: () => Promise<T>
): Promise<ServiceResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: toServiceError(err) };
  }
}
