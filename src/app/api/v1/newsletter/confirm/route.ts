import { and, eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/server/db";
import { newsletterSubscribers } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import {
  buildConsumedTokenPlaceholder,
  hashNewsletterToken,
  isConfirmationTokenExpired,
  isValidNewsletterTokenFormat,
} from "@/server/lib/newsletter";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import { newsletterTokenBodySchema } from "@/server/lib/validation/public-api";
import { ContentServiceError } from "@/server/types/service";

async function confirmToken(rawToken: string | null | undefined, request: Request) {
  const ip = getClientIp(request);
  const rl = await checkRateLimit(`newsletter-confirm:${ip}`, 20, 300);
  if (!rl.allowed) {
    throw new ContentServiceError(
      "RATE_LIMITED",
      "Too many confirmation attempts. Please try again later."
    );
  }

  const token = rawToken?.trim();
  if (!token || !isValidNewsletterTokenFormat(token)) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "A valid confirmation token is required."
    );
  }

  const tokenHash = hashNewsletterToken(token);
  const db = getDb();
  const rows = await db
    .select({
      id: newsletterSubscribers.id,
      email: newsletterSubscribers.email,
      status: newsletterSubscribers.status,
      confirmationExpiresAt: newsletterSubscribers.confirmationExpiresAt,
    })
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.confirmationToken, tokenHash))
    .limit(1);

  if (rows.length === 0) {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Invalid or expired confirmation link."
    );
  }

  const subscriber = rows[0];
  if (subscriber.status !== "pending") {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Invalid or expired confirmation link."
    );
  }

  if (isConfirmationTokenExpired(subscriber.confirmationExpiresAt)) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "This confirmation link has expired. Please subscribe again to request a new link."
    );
  }

  const updated = await db
    .update(newsletterSubscribers)
    .set({
      status: "active",
      confirmedAt: new Date(),
      unsubscribedAt: null,
      confirmationToken: buildConsumedTokenPlaceholder(),
      confirmationExpiresAt: null,
    })
    .where(
      and(
        eq(newsletterSubscribers.id, subscriber.id),
        eq(newsletterSubscribers.status, "pending"),
        eq(newsletterSubscribers.confirmationToken, tokenHash)
      )
    )
    .returning({ id: newsletterSubscribers.id });

  if (updated.length === 0) {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Invalid or expired confirmation link."
    );
  }

  metric("newsletter.confirmed", 1, { outcome: "success" });

  return {
    status: "active",
    email: subscriber.email,
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const data = await confirmToken(searchParams.get("token"), request);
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
        parsed.error.issues[0]?.message || "A valid confirmation token is required.",
        parsed.error.flatten()
      );
    }
    const data = await confirmToken(parsed.data.token, request);
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}
