import { apiError, apiSuccess } from "@/lib/api-response";
import { requirePermissionSession } from "@/lib/auth-guards";
import { getEditorialSubmission } from "@/services/editorial.service";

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
