import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requireAdminApiSession } from "@/server/lib/admin-route-helpers";
import { getAdminUserDetail } from "@/server/services/admin.service";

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
