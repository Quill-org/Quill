import { NextResponse } from "next/server";
import { mapDatabaseError, sanitizeDatabaseErrorForLog } from "@/server/lib/db-errors";
import { type ServiceError } from "@/server/types/service";

const STATUS_BY_CODE: Record<ServiceError["code"], number> = {
  NOT_FOUND: 404,
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  SERVICE_UNAVAILABLE: 503,
  INTERNAL_ERROR: 500,
};

export function apiSuccess<T>(data: T, status = 200) {
  return NextResponse.json({ ok: true, data }, { status });
}

export function apiError(err: unknown) {
  const mappedDbError = mapDatabaseError(err);
  if (mappedDbError) {
    if (mappedDbError.code === "INTERNAL_ERROR") {
      console.error("[Database Error]", sanitizeDatabaseErrorForLog(err));
    }
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: mappedDbError.code,
          message: mappedDbError.message,
          ...(mappedDbError.details ? { details: mappedDbError.details } : {}),
        },
      },
      { status: STATUS_BY_CODE[mappedDbError.code] ?? 500 }
    );
  }

  console.error("[API Error]", sanitizeDatabaseErrorForLog(err));
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred.",
      },
    },
    { status: 500 }
  );
}
