import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requirePermissionSession } from "@/server/lib/auth-guards";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import {
  findForbiddenFields,
  FORBIDDEN_WRITER_DRAFT_FIELDS,
  parseWriterDraftListQuery,
  writerDraftCreateSchema,
} from "@/server/lib/validation/writer";
import {
  createWriterDraft,
  listWriterDrafts,
} from "@/server/services/writer.service";
import { ContentServiceError } from "@/server/types/service";

export async function GET(request: Request) {
  try {
    const authSession = await requirePermissionSession(
      request,
      "content:edit_own_draft",
      { requireVerifiedEmail: true, authoritative: true }
    );

    const { searchParams } = new URL(request.url);
    const parsed = parseWriterDraftListQuery(searchParams);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.message,
        parsed.details
      );
    }

    const data = await listWriterDrafts(authSession.user.id, parsed.data);
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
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
        "Too many draft creation requests. Please pause briefly."
      );
    }

    const body = await parseJsonBody(request, 120_000);
    const forbidden = findForbiddenFields(body, FORBIDDEN_WRITER_DRAFT_FIELDS);
    if (forbidden.length > 0) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        `Fields (${forbidden.join(", ")}) cannot be set when creating drafts.`
      );
    }

    const parsed = writerDraftCreateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid draft payload.",
        parsed.error.flatten()
      );
    }

    const draft = await createWriterDraft(authSession, parsed.data);
    return apiSuccess({ draft }, 201);
  } catch (err) {
    return apiError(err);
  }
}
