import { eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import crypto from "node:crypto";
import { getDb } from "@/db";
import { newsletterSubscribers } from "@/db/schema";
import { apiError, apiSuccess } from "@/lib/api-response";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { newsletterSubscribeSchema } from "@/lib/validation/schemas";
import { ContentServiceError } from "@/types/service";

export async function POST(request: Request) {
  const startedAt = performance.now();
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`newsletter:${ip}`, 10, 300);
    if (!rl.allowed) {
      metric("newsletter.subscribed", 1, { outcome: "rate_limited" });
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many subscription attempts. Please try again in a few minutes."
      );
    }

    const body = await request.json();
    const parsed = newsletterSubscribeSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid email address."
      );
    }

    const email = parsed.data.email.toLowerCase();
    const db = getDb();
    const existing = await db
      .select()
      .from(newsletterSubscribers)
      .where(eq(newsletterSubscribers.email, email))
      .limit(1);

    if (existing.length > 0 && existing[0].status === "active") {
      metric("newsletter.subscribed", 1, { outcome: "already_active" });
      return apiSuccess({
        status: "active",
        message: "This email address is already confirmed for Quill briefings.",
      });
    }

    const confirmationToken = crypto.randomBytes(24).toString("hex");
    const unsubscribeToken =
      existing[0]?.unsubscribeToken || crypto.randomBytes(24).toString("hex");

    if (existing.length > 0) {
      await db
        .update(newsletterSubscribers)
        .set({
          status: "pending",
          confirmationToken,
          unsubscribeToken,
          unsubscribedAt: null,
        })
        .where(eq(newsletterSubscribers.id, existing[0].id));
    } else {
      await db.insert(newsletterSubscribers).values({
        id: `sub_${crypto.randomUUID()}`,
        email,
        status: "pending",
        confirmationToken,
        unsubscribeToken,
      });
    }

    metric("newsletter.subscribed", 1, { outcome: "pending" });
    metric("newsletter.duration_ms", performance.now() - startedAt);

    return apiSuccess(
      {
        status: "pending",
        message:
          "Subscription recorded. Confirm your address using the verification link below.",
        confirmPath: `/newsletter/confirm?token=${confirmationToken}`,
      },
      201
    );
  } catch (err) {
    metric("newsletter.subscribed", 1, { outcome: "error" });
    return apiError(err);
  }
}
