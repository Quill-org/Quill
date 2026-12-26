import { desc, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { newsletterSubscribers } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { logAuditEvent } from "@/server/lib/audit";
import { requireStaffApiSession } from "@/server/lib/auth-guards";
import { parseJsonBody } from "@/server/lib/request";
import { ContentServiceError } from "@/server/types/service";

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  try {
    await requireStaffApiSession(request);
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format");

    const rows = await getDb()
      .select({
        id: newsletterSubscribers.id,
        email: newsletterSubscribers.email,
        status: newsletterSubscribers.status,
        confirmedAt: newsletterSubscribers.confirmedAt,
        unsubscribedAt: newsletterSubscribers.unsubscribedAt,
        createdAt: newsletterSubscribers.createdAt,
      })
      .from(newsletterSubscribers)
      .orderBy(desc(newsletterSubscribers.createdAt));

    if (format === "csv") {
      const header = ["Email", "Status", "Confirmed At", "Created At"].join(",");
      const lines = rows.map((row) =>
        [
          escapeCsvCell(row.email),
          escapeCsvCell(row.status),
          escapeCsvCell(row.confirmedAt ? row.confirmedAt.toISOString() : ""),
          escapeCsvCell(row.createdAt.toISOString()),
        ].join(",")
      );
      return new Response([header, ...lines].join("\n"), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="quill-subscribers.csv"',
        },
      });
    }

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
      !["pending", "active", "unsubscribed"].includes(body.status)
    ) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Valid subscriber id and status are required."
      );
    }

    const updated = await getDb()
      .update(newsletterSubscribers)
      .set({
        status: body.status,
        confirmedAt: body.status === "active" ? new Date() : null,
        unsubscribedAt: body.status === "unsubscribed" ? new Date() : null,
      })
      .where(eq(newsletterSubscribers.id, body.id))
      .returning({ id: newsletterSubscribers.id });

    if (updated.length === 0) {
      throw new ContentServiceError("NOT_FOUND", "Subscriber not found.");
    }

    await logAuditEvent({
      actorUserId: staff.user.id,
      action: "newsletter.status_update",
      entityType: "subscriber",
      entityId: body.id,
      details: { status: body.status },
    });

    return apiSuccess({ updated: true });
  } catch (err) {
    return apiError(err);
  }
}
