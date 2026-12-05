import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requirePermissionSession } from "@/server/lib/auth-guards";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import {
  findForbiddenFields,
  FORBIDDEN_WRITER_DRAFT_FIELDS,
  writerDraftUpdateSchema,
} from "@/server/lib/validation/writer";
import {
  deleteOwnedWriterDraft,
  getOwnedWriterDraft,
  updateOwnedWriterDraft,
} from "@/server/services/writer.service";
import { ContentServiceError } from "@/server/types/service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authSession = await requirePermissionSession(
      request,
      "content:edit_own_draft",
      { requireVerifiedEmail: true, authoritative: true }
    );
    const { id } = await context.params;
    const draft = await getOwnedWriterDraft(authSession.user.id, id);
    return apiSuccess({ draft });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authSession = await requirePermissionSession(
      request,
      "content:edit_own_draft",
      { requireVerifiedEmail: true, authoritative: true }
    );

    const ip = getClientIp(request);
    const rl = await checkRateLimit(
      `writer-drafts:${authSession.user.id}:${ip}`,
      120,
      300
    );
    if (!rl.allowed) {
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many draft updates. Please pause briefly."
      );
    }

    const { id } = await context.params;
    const body = await parseJsonBody(request, 120_000);
    const forbidden = findForbiddenFields(body, FORBIDDEN_WRITER_DRAFT_FIELDS);
    if (forbidden.length > 0) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        `Fields (${forbidden.join(", ")}) cannot be updated by writers.`
      );
    }

    const parsed = writerDraftUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid draft update payload.",
        parsed.error.flatten()
      );
    }

    const draft = await updateOwnedWriterDraft(
      authSession.user.id,
      id,
      parsed.data
    );
    return apiSuccess({ draft });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authSession = await requirePermissionSession(
      request,
      "content:edit_own_draft",
      { requireVerifiedEmail: true, authoritative: true }
    );

    const ip = getClientIp(request);
    const rl = await checkRateLimit(
      `writer-drafts:${authSession.user.id}:${ip}`,
      60,
      300
    );
    if (!rl.allowed) {
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many draft deletion requests. Please pause briefly."
      );
    }

    const { id } = await context.params;
    const result = await deleteOwnedWriterDraft(authSession.user.id, id);
    return apiSuccess(result);
  } catch (err) {
    return apiError(err);
  }
}
