import { apiError, apiSuccess } from "@/lib/api-response";
import { requireAdminApiSession } from "@/lib/admin-route-helpers";
import { getAdminUserDetail } from "@/services/admin.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdminApiSession(request, "users:manage", {
      prefix: "admin-user-detail",
      limit: 120,
      windowSeconds: 300,
    });
    const { id } = await context.params;
    const userRecord = await getAdminUserDetail(id);
    return apiSuccess({ user: userRecord });
  } catch (err) {
    return apiError(err);
  }
}
