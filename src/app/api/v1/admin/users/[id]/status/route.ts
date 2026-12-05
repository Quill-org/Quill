import { apiError, apiSuccess } from "@/server/lib/api-response";
import {
  parseAdminMutationJsonBody,
  requireAdminApiSession,
} from "@/server/lib/admin-route-helpers";
import { adminAccountStatusSchema } from "@/server/lib/validation/admin";
import { updateAdminUserStatus } from "@/server/services/admin.service";
import { ContentServiceError } from "@/server/types/service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authSession = await requireAdminApiSession(request, "users:manage", {
      prefix: "admin-user-status",
      limit: 30,
      windowSeconds: 300,
    });

    const { id } = await context.params;
    const body = await parseAdminMutationJsonBody(request, 4096);
    const parsed = adminAccountStatusSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid account status update.",
        parsed.error.flatten()
      );
    }

    const updatedUser = await updateAdminUserStatus(
      authSession,
      id,
      parsed.data
    );
    return apiSuccess({ user: updatedUser });
  } catch (err) {
    return apiError(err);
  }
}
