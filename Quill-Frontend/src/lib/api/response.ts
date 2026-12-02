import {
  ApiError,
  defaultCodeForHttpStatus,
  defaultMessageForHttpStatus,
} from "./errors.ts";

export interface ApiSuccessEnvelope<T> {
  ok: true;
  data: T;
}

export interface ApiErrorEnvelope {
  ok: false;
  error: {
    code?: unknown;
    message?: unknown;
    details?: unknown;
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isJsonContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  const mime = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  return mime === "application/json" || mime.endsWith("+json");
}

function looksLikeJsonPayload(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.startsWith("{") || trimmed.startsWith("[");
}

function buildErrorFromPayload(
  status: number,
  payload: unknown,
  requestUrl: string
): ApiError {
  if (isPlainRecord(payload)) {
    // Standard Quill backend envelope: { ok: false, error: { code, message, details } }
    if (isPlainRecord(payload.error)) {
      const rawCode = payload.error.code;
      const rawMessage = payload.error.message;
      return new ApiError({
        code:
          typeof rawCode === "string" && rawCode.trim()
            ? rawCode.trim()
            : defaultCodeForHttpStatus(status),
        message:
          typeof rawMessage === "string" && rawMessage.trim()
            ? rawMessage.trim()
            : defaultMessageForHttpStatus(status),
        status,
        details: payload.error.details,
        payload,
        url: requestUrl,
      });
    }

    // Flat JSON error shape (e.g. Better Auth `{ code, message }` or `{ message }`)
    const rawCode = payload.code;
    const rawMessage = payload.message;
    if (typeof rawMessage === "string" && rawMessage.trim()) {
      return new ApiError({
        code:
          typeof rawCode === "string" && rawCode.trim()
            ? rawCode.trim()
            : defaultCodeForHttpStatus(status),
        message: rawMessage.trim(),
        status,
        details: payload.details,
        payload,
        url: requestUrl,
      });
    }
  }

  return new ApiError({
    code: defaultCodeForHttpStatus(status),
    message: defaultMessageForHttpStatus(status),
    status,
    payload,
    url: requestUrl,
  });
}

/**
 * Safely parses HTTP responses from the Quill backend.
 * - Handles 204/205 and empty responses cleanly.
 * - Unwraps `{ ok: true, data }` envelopes.
 * - Throws structured `ApiError` for `{ ok: false, error }`, non-2xx statuses, or invalid JSON.
 * - Preserves non-JSON 2xx payloads (e.g. text/csv) without throwing JSON parse errors.
 */
export async function parseApiResponse<T>(
  response: Response,
  requestUrl: string
): Promise<T> {
  if (response.status === 204 || response.status === 205) {
    return undefined as T;
  }

  let rawText: string;
  try {
    rawText = await response.text();
  } catch (err) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Failed to read the response body from the server.",
      status: response.status,
      url: requestUrl,
      cause: err,
    });
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    if (!response.ok) {
      throw buildErrorFromPayload(response.status, undefined, requestUrl);
    }
    return undefined as T;
  }

  const contentType = response.headers.get("content-type");
  const expectJson = isJsonContentType(contentType);

  let parsed: unknown;
  let parsedAsJson = false;

  if (expectJson || looksLikeJsonPayload(trimmed)) {
    try {
      parsed = JSON.parse(trimmed) as unknown;
      parsedAsJson = true;
    } catch (err) {
      if (expectJson && response.ok) {
        throw new ApiError({
          code: "INVALID_RESPONSE",
          message: "Server returned malformed JSON.",
          status: response.status,
          url: requestUrl,
          cause: err,
        });
      }
      if (!response.ok) {
        throw buildErrorFromPayload(response.status, undefined, requestUrl);
      }
    }
  }

  if (!response.ok) {
    throw buildErrorFromPayload(
      response.status,
      parsedAsJson ? parsed : { contentType: contentType ?? "text/plain" },
      requestUrl
    );
  }

  if (!parsedAsJson) {
    return rawText as unknown as T;
  }

  if (isPlainRecord(parsed) && "ok" in parsed && typeof parsed.ok === "boolean") {
    if (parsed.ok === false) {
      throw buildErrorFromPayload(
        response.status >= 400 ? response.status : 400,
        parsed,
        requestUrl
      );
    }
    if ("data" in parsed) {
      return parsed.data as T;
    }
  }

  return parsed as T;
}
