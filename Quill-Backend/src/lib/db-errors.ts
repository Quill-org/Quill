import { ContentServiceError } from "../types/service.ts";

interface PgErrorLike {
  code?: unknown;
  message?: unknown;
  cause?: unknown;
  sourceError?: unknown;
}

const TRANSIENT_DB_CODES = new Set([
  "08000",
  "08001",
  "08003",
  "08004",
  "08006",
  "53300",
  "57P01",
  "57P02",
  "57P03",
  "ETIMEDOUT",
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
]);

export function extractDatabaseErrorCode(err: unknown): string | null {
  let current: unknown = err;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth++) {
    const obj = current as PgErrorLike;
    if (typeof obj.code === "string" && obj.code.length > 0) {
      return obj.code;
    }
    current = obj.cause ?? obj.sourceError ?? null;
  }
  return null;
}

export function mapDatabaseError(err: unknown): ContentServiceError | null {
  if (err instanceof ContentServiceError) {
    return err;
  }

  const code = extractDatabaseErrorCode(err);
  if (!code) return null;

  if (code === "23505") {
    return new ContentServiceError(
      "CONFLICT",
      "A record with this unique identifier already exists."
    );
  }

  if (code === "23503") {
    return new ContentServiceError(
      "VALIDATION_ERROR",
      "Referenced record does not exist or cannot be linked."
    );
  }

  if (
    code === "23502" ||
    code === "23514" ||
    code === "22P02" ||
    code === "22001"
  ) {
    return new ContentServiceError(
      "VALIDATION_ERROR",
      "Invalid database input value."
    );
  }

  if (TRANSIENT_DB_CODES.has(code)) {
    return new ContentServiceError(
      "INTERNAL_ERROR",
      "Database service is temporarily unavailable."
    );
  }

  return null;
}

export function sanitizeDatabaseErrorForLog(err: unknown): {
  name: string;
  code: string | null;
  message: string;
} {
  const code = extractDatabaseErrorCode(err);
  const rawMessage =
    err instanceof Error ? err.message : "Unknown database or runtime error";
  const redactedMessage = rawMessage.replace(
    /postgres(?:ql)?:\/\/[^\s"'`]+/gi,
    "postgresql://[REDACTED]"
  );

  return {
    name: err instanceof Error ? err.name : typeof err,
    code,
    message: redactedMessage.slice(0, 300),
  };
}
