import { eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/server/db";
import { newsletterSubscribers } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { isValidNewsletterTokenFormat } from "@/server/lib/newsletter";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import { newsletterTokenBodySchema } from "@/server/lib/validation/public-api";
import { ContentServiceError } from "@/server/types/service";

async function processUnsubscribe(
  token: string | null | undefined,
  request: Request
) {
  const ip = getClientIp(request);
  const rl = await checkRateLimit(`newsletter-unsub:${ip}`, 20, 300);
  if (!rl.allowed) {
    throw new ContentServiceError(
      "RATE_LIMITED",
      "Too many unsubscribe attempts. Please try again later."
    );
  }

  const cleaned = token?.trim();
  if (!cleaned || !isValidNewsletterTokenFormat(cleaned)) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "A valid unsubscribe token is required."
    );
  }

  const db = getDb();
  const rows = await db
    .select({
      id: newsletterSubscribers.id,
      email: newsletterSubscribers.email,
    })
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
    const data = await processUnsubscribe(searchParams.get("token"), request);
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request, 2048);
    const parsed = newsletterTokenBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "A valid unsubscribe token is required.",
        parsed.error.flatten()
      );
    }
    const data = await processUnsubscribe(parsed.data.token, request);
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}
