import { apiError, apiSuccess } from "@/lib/api-response";
import { requireAdminApiSession } from "@/lib/admin-route-helpers";
import { parseAdminAuditLogQuery } from "@/lib/validation/admin";
import { listAdminAuditLogs } from "@/services/admin.service";
import { ContentServiceError } from "@/types/service";

export async function GET(request: Request) {
  try {
    await requireAdminApiSession(request, "users:manage", {
      prefix: "admin-audit-log",
      limit: 120,
      windowSeconds: 300,
    });

    const { searchParams } = new URL(request.url);
    const parsed = parseAdminAuditLogQuery(searchParams);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.message,
        parsed.details
      );
    }

    const data = await listAdminAuditLogs(parsed.data);
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}
