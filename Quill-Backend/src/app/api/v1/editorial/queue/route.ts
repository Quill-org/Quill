import { apiError, apiSuccess } from "@/lib/api-response";
import { requirePermissionSession } from "@/lib/auth-guards";
import { parseEditorialQueueQuery } from "@/lib/validation/editorial";
import { listEditorialQueue } from "@/services/editorial.service";
import { ContentServiceError } from "@/types/service";

export async function GET(request: Request) {
  try {
    const authSession = await requirePermissionSession(
      request,
      "content:review",
      { requireVerifiedEmail: true, authoritative: true }
    );

    const { searchParams } = new URL(request.url);
    const parsed = parseEditorialQueueQuery(searchParams);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.message,
        parsed.details
      );
    }

    const data = await listEditorialQueue(authSession.user.id, parsed.data);
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}
