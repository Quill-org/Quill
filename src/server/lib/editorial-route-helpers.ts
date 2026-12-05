import { requirePermissionSession, type AuthenticatedUserSession } from "@/server/lib/auth-guards";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import type { Permission } from "@/server/lib/roles";
import { findForbiddenEditorialFields } from "@/server/lib/validation/editorial";
import { ContentServiceError } from "@/server/types/service";

export async function parseOptionalEditorialJsonBody(
  request: Request,
  maxBytes = 8192
): Promise<Record<string, unknown>> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        `Request payload exceeds maximum allowed size (${maxBytes} bytes).`
      );
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Unable to read request body."
    );
  }

  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      `Request payload exceeds maximum allowed size (${maxBytes} bytes).`
    );
  }

  if (!rawText.trim()) {
    return {};
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new ContentServiceError("VALIDATION_ERROR", "Malformed JSON body.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "JSON request body must be an object."
    );
  }

  const forbidden = findForbiddenEditorialFields(parsed);
  if (forbidden.length > 0) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      `Fields (${forbidden.join(", ")}) cannot be set directly by clients.`
    );
  }

  return parsed as Record<string, unknown>;
}

export async function requireEditorialActionSession(
  request: Request,
  permission: Permission,
  rateLimitPrefix: string,
  limit = 60,
  windowSeconds = 300
): Promise<AuthenticatedUserSession> {
  const authSession = await requirePermissionSession(request, permission, {
    requireVerifiedEmail: true,
    authoritative: true,
  });

  const ip = getClientIp(request);
  const rl = await checkRateLimit(
    `${rateLimitPrefix}:${authSession.user.id}:${ip}`,
    limit,
    windowSeconds
  );
  if (!rl.allowed) {
    throw new ContentServiceError(
      "RATE_LIMITED",
      "Too many workflow actions right now. Please pause briefly and try again."
    );
  }

  return authSession;
}
