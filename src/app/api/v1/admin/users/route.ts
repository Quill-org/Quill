import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requireAdminApiSession } from "@/server/lib/admin-route-helpers";
import { parseAdminUsersQuery } from "@/server/lib/validation/admin";
import { listAdminUsers } from "@/server/services/admin.service";
import { ContentServiceError } from "@/server/types/service";

export async function GET(request: Request) {
  try {
    await requireAdminApiSession(request, "users:manage", {
      prefix: "admin-users-list",
      limit: 120,
      windowSeconds: 300,
    });

    const { searchParams } = new URL(request.url);
    const parsed = parseAdminUsersQuery(searchParams);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.message,
        parsed.details
      );
    }

    const data = await listAdminUsers(parsed.data);
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}
