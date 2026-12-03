import { apiError, apiSuccess } from "@/lib/api-response";
import { requireAdminApiSession } from "@/lib/admin-route-helpers";
import { parseAdminUsersQuery } from "@/lib/validation/admin";
import { listAdminUsers } from "@/services/admin.service";
import { ContentServiceError } from "@/types/service";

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
