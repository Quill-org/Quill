import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requireAdminApiSession } from "@/server/lib/admin-route-helpers";
import { getAdminDashboardOverview } from "@/server/services/admin.service";

export async function GET(request: Request) {
  try {
    await requireAdminApiSession(request, "users:manage", {
      prefix: "admin-dashboard",
      limit: 120,
      windowSeconds: 300,
    });
    const overview = await getAdminDashboardOverview();
    return apiSuccess(overview);
  } catch (err) {
    return apiError(err);
  }
}
