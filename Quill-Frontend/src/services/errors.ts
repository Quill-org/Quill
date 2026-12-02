import { isApiError } from "@/lib/api";
import { ServiceError, ServiceResult } from "@/types/service";

export class ContentServiceError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ContentServiceError";
    this.code = code;
  }
}

export function toServiceError(error: unknown): ServiceError {
  if (isApiError(error)) {
    return { code: error.code, message: error.message };
  }
  if (error instanceof ContentServiceError) {
    return { code: error.code, message: error.message };
  }
  if (error instanceof Error) {
    return { code: "CONTENT_SERVICE_ERROR", message: error.message };
  }
  return {
    code: "UNKNOWN_ERROR",
    message: "An unexpected error occurred while loading content.",
  };
}

export async function runServiceResult<T>(
  operation: () => Promise<T>
): Promise<ServiceResult<T>> {
  try {
    const data = await operation();
    return { ok: true, data };
  } catch (error) {
    return { ok: false, error: toServiceError(error) };
  }
}
