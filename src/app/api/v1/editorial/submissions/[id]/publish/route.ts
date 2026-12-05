import { apiError, apiSuccess } from "@/server/lib/api-response";
import {
  parseOptionalEditorialJsonBody,
  requireEditorialActionSession,
} from "@/server/lib/editorial-route-helpers";
import { editorialEmptyActionBodySchema } from "@/server/lib/validation/editorial";
import { publishEditorialSubmission } from "@/server/services/editorial.service";
import { ContentServiceError } from "@/server/types/service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authSession = await requireEditorialActionSession(
      request,
      "content:publish",
      "editorial-publish",
      40,
      300
    );

    const { id } = await context.params;
    const body = await parseOptionalEditorialJsonBody(request, 1024);
    const parsed = editorialEmptyActionBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Publishing metadata is managed on the server and cannot be overridden."
      );
    }

    const submission = await publishEditorialSubmission(authSession, id);
    return apiSuccess({ submission });
  } catch (err) {
    return apiError(err);
  }
}
