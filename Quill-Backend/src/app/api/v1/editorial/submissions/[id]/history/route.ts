import { apiError, apiSuccess } from "@/lib/api-response";
import { requirePermissionSession } from "@/lib/auth-guards";
import { getEditorialSubmissionHistory } from "@/services/editorial.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requirePermissionSession(request, "content:review", {
      requireVerifiedEmail: true,
      authoritative: true,
    });
    const { id } = await context.params;
    const history = await getEditorialSubmissionHistory(id);
    return apiSuccess(history);
  } catch (err) {
    return apiError(err);
  }
}
