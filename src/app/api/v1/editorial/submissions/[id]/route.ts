import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requirePermissionSession } from "@/server/lib/auth-guards";
import { getEditorialSubmission } from "@/server/services/editorial.service";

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
    const submission = await getEditorialSubmission(id);
    return apiSuccess({ submission });
  } catch (err) {
    return apiError(err);
  }
}
