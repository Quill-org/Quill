import { apiError, apiSuccess } from "@/lib/api-response";
import {
  parseOptionalEditorialJsonBody,
  requireEditorialActionSession,
} from "@/lib/editorial-route-helpers";
import { writerSubmitBodySchema } from "@/lib/validation/editorial";
import { resubmitWriterDraft } from "@/services/editorial.service";
import { ContentServiceError } from "@/types/service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authSession = await requireEditorialActionSession(
      request,
      "content:submit_own",
      "writer-resubmit",
      30,
      300
    );

    const { id } = await context.params;
    const body = await parseOptionalEditorialJsonBody(request, 2048);
    const parsed = writerSubmitBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid resubmission note.",
        parsed.error.flatten()
      );
    }

    const draft = await resubmitWriterDraft(authSession, id, parsed.data);
    return apiSuccess({ draft });
  } catch (err) {
    return apiError(err);
  }
}
