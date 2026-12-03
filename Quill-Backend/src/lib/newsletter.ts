import crypto from "node:crypto";
import {
  isEmailServiceConfigured,
  resolveFrontendAppUrl,
} from "./email/config.ts";
import {
  sendTransactionalEmail,
  type EmailDeliveryPorts,
} from "./email/service.ts";
import { renderNewsletterConfirmEmailTemplate } from "./email/templates.ts";

export const NEWSLETTER_CONFIRMATION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function generateNewsletterToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function hashNewsletterToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function isValidNewsletterTokenFormat(rawToken: string): boolean {
  return /^[a-f0-9]{48,128}$/i.test(rawToken.trim());
}

export function getConfirmationExpiryDate(from: Date = new Date()): Date {
  return new Date(from.getTime() + NEWSLETTER_CONFIRMATION_TTL_MS);
}

export function isConfirmationTokenExpired(
  expiresAt: Date | string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!expiresAt) return true;
  const date = expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
  if (Number.isNaN(date.getTime())) return true;
  return date.getTime() <= now.getTime();
}

export function buildConsumedTokenPlaceholder(): string {
  return `consumed:${crypto.randomUUID()}`;
}

export function isEmailDeliveryConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return isEmailServiceConfigured(env);
}

export async function dispatchNewsletterConfirmationEmail(
  params: {
    email: string;
    rawConfirmationToken: string;
    unsubscribeToken: string;
  },
  ports: EmailDeliveryPorts = {}
): Promise<{ delivered: boolean; messageId: string | null }> {
  if (!isEmailDeliveryConfigured(ports.env)) {
    return { delivered: false, messageId: null };
  }

  const appUrl = resolveFrontendAppUrl(ports.env);
  const confirmUrl = `${appUrl}/newsletter/confirm?token=${encodeURIComponent(
    params.rawConfirmationToken
  )}`;
  const unsubscribeUrl = `${appUrl}/newsletter/unsubscribe?token=${encodeURIComponent(
    params.unsubscribeToken
  )}`;

  const template = renderNewsletterConfirmEmailTemplate({
    actionUrl: confirmUrl,
    unsubscribeUrl,
    expiresInHours: 24,
  });

  const sent = await sendTransactionalEmail(
    {
      to: params.email,
      template,
      category: "newsletter_confirmation",
    },
    ports
  );

  return {
    delivered: sent.delivered,
    messageId: sent.messageId,
  };
}
