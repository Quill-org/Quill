import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requirePermissionSession } from "@/server/lib/auth-guards";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import {
  findForbiddenFields,
  FORBIDDEN_WRITER_PROFILE_FIELDS,
  writerProfileUpdateSchema,
} from "@/server/lib/validation/writer";
import {
  resolveOrCreateWriterProfile,
  updateWriterProfile,
} from "@/server/services/writer.service";
import { ContentServiceError } from "@/server/types/service";

export async function GET(request: Request) {
  try {
    const authSession = await requirePermissionSession(
      request,
      "content:edit_own_draft",
      { requireVerifiedEmail: true, authoritative: true }
    );
    const profile = await resolveOrCreateWriterProfile(authSession);
    return apiSuccess({ profile });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const authSession = await requirePermissionSession(
      request,
      "content:edit_own_draft",
      { requireVerifiedEmail: true, authoritative: true }
    );

    const ip = getClientIp(request);
    const rl = await checkRateLimit(
      `writer-profile:${authSession.user.id}:${ip}`,
      30,
      300
    );
    if (!rl.allowed) {
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many profile updates. Please wait briefly and try again."
      );
    }

    const body = await parseJsonBody(request, 4096);
    const forbidden = findForbiddenFields(body, FORBIDDEN_WRITER_PROFILE_FIELDS);
    if (forbidden.length > 0) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        `Fields (${forbidden.join(", ")}) cannot be updated by writers.`
      );
    }

    const parsed = writerProfileUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid writer profile payload.",
        parsed.error.flatten()
      );
    }

    const profile = await updateWriterProfile(authSession, parsed.data);
    return apiSuccess({ profile });
  } catch (err) {
    return apiError(err);
  }
}
