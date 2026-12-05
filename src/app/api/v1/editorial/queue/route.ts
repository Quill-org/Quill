import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requirePermissionSession } from "@/server/lib/auth-guards";
import { parseEditorialQueueQuery } from "@/server/lib/validation/editorial";
import { listEditorialQueue } from "@/server/services/editorial.service";
import { ContentServiceError } from "@/server/types/service";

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
