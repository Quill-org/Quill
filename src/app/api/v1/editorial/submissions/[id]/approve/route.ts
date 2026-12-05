import { apiError, apiSuccess } from "@/server/lib/api-response";
import {
  parseOptionalEditorialJsonBody,
  requireEditorialActionSession,
} from "@/server/lib/editorial-route-helpers";
import { editorialApproveBodySchema } from "@/server/lib/validation/editorial";
import { approveEditorialSubmission } from "@/server/services/editorial.service";
import { ContentServiceError } from "@/server/types/service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authSession = await requireEditorialActionSession(
      request,
      "content:review",
      "editorial-approve",
      60,
      300
    );

    const { id } = await context.params;
    const body = await parseOptionalEditorialJsonBody(request, 8192);
    const parsed = editorialApproveBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid approval details.",
        parsed.error.flatten()
      );
    }

    const submission = await approveEditorialSubmission(
      authSession,
      id,
      parsed.data
    );
    return apiSuccess({ submission });
  } catch (err) {
    return apiError(err);
  }
}
