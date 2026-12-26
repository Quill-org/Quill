import { desc, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { contactMessages } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { logAuditEvent } from "@/server/lib/audit";
import { requireStaffApiSession } from "@/server/lib/auth-guards";
import { parseJsonBody } from "@/server/lib/request";
import { ContentServiceError } from "@/server/types/service";

export async function GET(request: Request) {
  try {
    await requireStaffApiSession(request);
    const rows = await getDb()
      .select()
      .from(contactMessages)
      .orderBy(desc(contactMessages.createdAt))
      .limit(100);
    return apiSuccess(rows);
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const staff = await requireStaffApiSession(request);
    const body = (await parseJsonBody(request, 2048)) as {
      id?: string;
      status?: string;
    };
    if (
      !body.id ||
      !body.status ||
      !["new", "read", "resolved"].includes(body.status)
    ) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Valid message id and status are required."
      );
    }

    const updated = await getDb()
      .update(contactMessages)
      .set({ status: body.status })
      .where(eq(contactMessages.id, body.id))
      .returning({ id: contactMessages.id });

    if (updated.length === 0) {
      throw new ContentServiceError("NOT_FOUND", "Message not found.");
    }

    await logAuditEvent({
      actorUserId: staff.user.id,
      action: "contact.status_update",
      entityType: "contact_message",
      entityId: body.id,
      details: { status: body.status },
    });

    return apiSuccess({ updated: true });
  } catch (err) {
    return apiError(err);
  }
}
