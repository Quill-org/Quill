import { apiError, apiSuccess } from "@/lib/api-response";
import {
  parseAdminMutationJsonBody,
  requireAdminApiSession,
} from "@/lib/admin-route-helpers";
import { adminRoleUpdateSchema } from "@/lib/validation/admin";
import { updateAdminUserRole } from "@/services/admin.service";
import { ContentServiceError } from "@/types/service";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const authSession = await requireAdminApiSession(request, "roles:assign", {
      prefix: "admin-user-role",
      limit: 30,
      windowSeconds: 300,
    });

    const { id } = await context.params;
    const body = await parseAdminMutationJsonBody(request, 4096);
    const parsed = adminRoleUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid role update payload.",
        parsed.error.flatten()
      );
    }

    const updatedUser = await updateAdminUserRole(authSession, id, parsed.data);
    return apiSuccess({ user: updatedUser });
  } catch (err) {
    return apiError(err);
  }
}
