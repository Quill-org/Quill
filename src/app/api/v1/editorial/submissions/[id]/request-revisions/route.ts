import { apiError, apiSuccess } from "@/server/lib/api-response";
import {
  parseOptionalEditorialJsonBody,
  requireEditorialActionSession,
} from "@/server/lib/editorial-route-helpers";
import { editorialDecisionFeedbackSchema } from "@/server/lib/validation/editorial";
import { requestEditorialRevisions } from "@/server/services/editorial.service";
import { ContentServiceError } from "@/server/types/service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authSession = await requireEditorialActionSession(
      request,
      "content:review",
      "editorial-request-revisions",
      60,
      300
    );

    const { id } = await context.params;
    const body = await parseOptionalEditorialJsonBody(request, 8192);
    const parsed = editorialDecisionFeedbackSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ||
          "Provide a clear editorial feedback message (minimum 10 characters).",
        parsed.error.flatten()
      );
    }

    const submission = await requestEditorialRevisions(
      authSession,
      id,
      parsed.data
    );
    return apiSuccess({ submission });
  } catch (err) {
    return apiError(err);
  }
}
