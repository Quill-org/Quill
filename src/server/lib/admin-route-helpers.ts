import {
  requirePermissionSession,
  type AuthenticatedUserSession,
} from "@/server/lib/auth-guards";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import type { Permission } from "@/server/lib/roles";
import { findForbiddenAdminFields } from "@/server/lib/validation/admin";
import { ContentServiceError } from "@/server/types/service";

export async function requireAdminApiSession(
  request: Request,
  permission: Permission = "users:manage",
  rateLimitConfig?: { prefix: string; limit: number; windowSeconds: number }
): Promise<AuthenticatedUserSession> {
  const authSession = await requirePermissionSession(request, permission, {
    requireVerifiedEmail: true,
    authoritative: true,
  });

  if (authSession.user.role !== "admin") {
    throw new ContentServiceError(
      "FORBIDDEN",
      "Administrator privileges required."
    );
  }

  if (rateLimitConfig) {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(
      `${rateLimitConfig.prefix}:${authSession.user.id}:${ip}`,
      rateLimitConfig.limit,
      rateLimitConfig.windowSeconds
    );
    if (!rl.allowed) {
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many administrative requests right now. Please pause briefly and try again."
      );
    }
  }

  return authSession;
}

export async function parseAdminMutationJsonBody(
  request: Request,
  maxBytes = 8192
): Promise<unknown> {
  const body = await parseJsonBody(request, maxBytes);
  const forbidden = findForbiddenAdminFields(body);
  if (forbidden.length > 0) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      `Protected fields (${forbidden.join(", ")}) cannot be supplied directly.`
    );
  }
  return body;
}
