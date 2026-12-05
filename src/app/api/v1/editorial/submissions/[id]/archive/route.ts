import { apiError, apiSuccess } from "@/server/lib/api-response";
import {
  parseOptionalEditorialJsonBody,
  requireEditorialActionSession,
} from "@/server/lib/editorial-route-helpers";
import { editorialEmptyActionBodySchema } from "@/server/lib/validation/editorial";
import { archiveEditorialSubmission } from "@/server/services/editorial.service";
import { ContentServiceError } from "@/server/types/service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authSession = await requireEditorialActionSession(
      request,
      "content:publish",
      "editorial-archive",
      40,
      300
    );

    const { id } = await context.params;
    const body = await parseOptionalEditorialJsonBody(request, 1024);
    const parsed = editorialEmptyActionBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Unsupported fields provided for archive action."
      );
    }

    const submission = await archiveEditorialSubmission(authSession, id);
    return apiSuccess({ submission });
  } catch (err) {
    return apiError(err);
  }
}
