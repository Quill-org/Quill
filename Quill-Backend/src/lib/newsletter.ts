import crypto from "node:crypto";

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

/**
 * Transactional email delivery (e.g. Resend/Postmark) is deferred to a later phase.
 * Until configured, confirmation tokens are generated, hashed at rest, and never
 * returned in public API responses.
 */
export function isEmailDeliveryConfigured(): boolean {
  return false;
}
