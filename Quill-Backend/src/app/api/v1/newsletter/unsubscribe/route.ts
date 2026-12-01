import { eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/db";
import { newsletterSubscribers } from "@/db/schema";
import { apiError, apiSuccess } from "@/lib/api-response";
import { ContentServiceError } from "@/types/service";

async function processUnsubscribe(token: string | null | undefined) {
  const cleaned = token?.trim();
  if (!cleaned) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Unsubscribe token is required."
    );
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.unsubscribeToken, cleaned))
    .limit(1);

  if (rows.length === 0) {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Invalid or expired unsubscribe link."
    );
  }

  const subscriber = rows[0];
  await db
    .update(newsletterSubscribers)
    .set({
      status: "unsubscribed",
      unsubscribedAt: new Date(),
    })
    .where(eq(newsletterSubscribers.id, subscriber.id));

  metric("newsletter.unsubscribed", 1, { outcome: "success" });

  return {
    status: "unsubscribed",
    email: subscriber.email,
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const data = await processUnsubscribe(searchParams.get("token"));
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      token?: string;
    };
    const data = await processUnsubscribe(body.token);
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}
