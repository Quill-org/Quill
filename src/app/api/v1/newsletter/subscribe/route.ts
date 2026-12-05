import { eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import crypto from "node:crypto";
import { getDb } from "@/server/db";
import { newsletterSubscribers } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import {
  dispatchNewsletterConfirmationEmail,
  generateNewsletterToken,
  getConfirmationExpiryDate,
  hashNewsletterToken,
  isEmailDeliveryConfigured,
} from "@/server/lib/newsletter";
import { EmailDeliveryError } from "@/server/lib/email/service";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import { newsletterSubscribeSchema } from "@/server/lib/validation/schemas";
import { ContentServiceError } from "@/server/types/service";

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

    const body = await parseJsonBody(request, 2048);
    const parsed = newsletterSubscribeSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid email address.",
        parsed.error.flatten()
      );
    }

    const email = parsed.data.email.toLowerCase();
    const db = getDb();
    const existing = await db
      .select({
        id: newsletterSubscribers.id,
        status: newsletterSubscribers.status,
        unsubscribeToken: newsletterSubscribers.unsubscribeToken,
      })
      .from(newsletterSubscribers)
      .where(eq(newsletterSubscribers.email, email))
      .limit(1);

    const emailDeliveryConfigured = isEmailDeliveryConfigured();

    if (existing.length > 0 && existing[0].status === "active") {
      metric("newsletter.subscribed", 1, { outcome: "already_active" });
      return apiSuccess(
        {
          accepted: true,
          status: "pending_verification",
          emailDeliveryConfigured,
          message:
            "If this email address is eligible, a confirmation link must be verified from your inbox before briefings begin.",
        },
        202
      );
    }

    const rawConfirmationToken = generateNewsletterToken();
    const confirmationTokenHash = hashNewsletterToken(rawConfirmationToken);
    const confirmationExpiresAt = getConfirmationExpiryDate();
    const unsubscribeToken =
      existing[0]?.unsubscribeToken || generateNewsletterToken();

    if (existing.length > 0) {
      await db
        .update(newsletterSubscribers)
        .set({
          status: "pending",
          confirmationToken: confirmationTokenHash,
          confirmationExpiresAt,
          unsubscribeToken,
          unsubscribedAt: null,
        })
        .where(eq(newsletterSubscribers.id, existing[0].id));
    } else {
      await db.insert(newsletterSubscribers).values({
        id: `sub_${crypto.randomUUID()}`,
        email,
        status: "pending",
        confirmationToken: confirmationTokenHash,
        confirmationExpiresAt,
        unsubscribeToken,
      });
    }

    if (emailDeliveryConfigured) {
      try {
        await dispatchNewsletterConfirmationEmail({
          email,
          rawConfirmationToken,
          unsubscribeToken,
        });
      } catch (emailErr) {
        if (emailErr instanceof EmailDeliveryError) {
          throw new ContentServiceError(
            "SERVICE_UNAVAILABLE",
            "Unable to deliver your confirmation email right now. Please try again shortly."
          );
        }
        throw new ContentServiceError(
          "SERVICE_UNAVAILABLE",
          "Unable to deliver your confirmation email right now. Please try again shortly."
        );
      }
    }

    metric("newsletter.subscribed", 1, {
      outcome: emailDeliveryConfigured ? "pending_emailed" : "pending",
    });
    metric("newsletter.duration_ms", performance.now() - startedAt);

    return apiSuccess(
      {
        accepted: true,
        status: "pending_verification",
        emailDeliveryConfigured,
        message: emailDeliveryConfigured
          ? "Check your inbox for a confirmation link to activate your Quill briefing subscription."
          : "Subscription recorded as pending verification. Email confirmation delivery will be enabled once the transactional email provider is configured.",
      },
      202
    );
  } catch (err) {
    metric("newsletter.subscribed", 1, { outcome: "error" });
    return apiError(err);
  }
}
