import { eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import { newsletterSubscribers } from "@/db/schema";
import { apiError, apiSuccess } from "@/lib/api-response";
import { ContentServiceError } from "@/types/service";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("token")?.trim();
    if (!token) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Confirmation token is required."
      );
    }

    const db = getDb();
    const rows = await db
      .select()
      .from(newsletterSubscribers)
      .where(eq(newsletterSubscribers.confirmationToken, token))
      .limit(1);

    if (rows.length === 0) {
      throw new ContentServiceError(
        "NOT_FOUND",
        "Invalid or expired confirmation link."
      );
    }

    const subscriber = rows[0];
    if (subscriber.status !== "active") {
      await db
        .update(newsletterSubscribers)
        .set({
          status: "active",
          confirmedAt: new Date(),
          unsubscribedAt: null,
        })
        .where(eq(newsletterSubscribers.id, subscriber.id));
    }

    metric("newsletter.confirmed", 1, { outcome: "success" });

    return apiSuccess({
      status: "active",
      email: subscriber.email,
      unsubscribePath: `/newsletter/unsubscribe?token=${subscriber.unsubscribeToken}`,
    });
  } catch (err) {
    return apiError(err);
  }
}
