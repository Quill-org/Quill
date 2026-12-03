import { apiClient, type ApiMethodOptions } from "./client.ts";
import { ApiError, isApiError } from "./errors.ts";
import { resolveConfiguredDataSource } from "../../services/providers/selector.ts";

export type NewsletterTokenAction = "confirm" | "unsubscribe";

export interface NewsletterTokenActionResult {
  status: "active" | "unsubscribed";
  email?: string;
  message: string;
  isMockPreview?: boolean;
}

export interface NewsletterTokenHttpClient {
  post<T>(path: string, body?: unknown, options?: ApiMethodOptions): Promise<T>;
}

const NEWSLETTER_TOKEN_FORMAT = /^[a-f0-9]{48,128}$/i;

export function validateNewsletterToken(rawToken: string | null | undefined): {
  valid: boolean;
  token?: string;
  message?: string;
} {
  const token = typeof rawToken === "string" ? rawToken.trim() : "";
  if (!token || !NEWSLETTER_TOKEN_FORMAT.test(token)) {
    return {
      valid: false,
      message: "This newsletter link is missing a valid security token.",
    };
  }
  return { valid: true, token };
}

export function toSafeNewsletterTokenActionErrorMessage(
  error: unknown,
  action: NewsletterTokenAction
): string {
  if (isApiError(error)) {
    if (error.code === "RATE_LIMITED" || error.status === 429) {
      return "Too many attempts. Please wait a few minutes before trying again.";
    }
    if (error.code === "TIMEOUT_ERROR" || error.code === "NETWORK_ERROR") {
      return "Unable to reach Quill right now. Please check your connection and try again.";
    }
    if (error.code === "CONFIGURATION_ERROR") {
      return "Newsletter verification is not configured on this frontend.";
    }
    if (error.status === 404 || error.code === "NOT_FOUND") {
      return action === "confirm"
        ? "This confirmation link is invalid, has already been used, or has expired."
        : "This unsubscribe link is invalid or no longer active.";
    }
    if (error.status === 400 || error.code === "VALIDATION_ERROR") {
      return (
        error.message ||
        (action === "confirm"
          ? "This confirmation link is invalid or has expired."
          : "This unsubscribe link is invalid.")
      );
    }
  }
  return action === "confirm"
    ? "Unable to confirm your subscription right now. Please try again shortly."
    : "Unable to complete unsubscribe right now. Please try again shortly.";
}

export async function confirmNewsletterSubscription(
  rawToken: string,
  options: {
    http?: NewsletterTokenHttpClient;
    resolveDataSource?: () => "mock" | "api";
  } = {}
): Promise<NewsletterTokenActionResult> {
  const checked = validateNewsletterToken(rawToken);
  if (!checked.valid || !checked.token) {
    throw new ApiError({
      code: "VALIDATION_ERROR",
      message:
        checked.message || "A valid newsletter confirmation token is required.",
      status: 400,
      url: "/api/v1/newsletter/confirm",
    });
  }

  const resolveSource =
    options.resolveDataSource ?? resolveConfiguredDataSource;
  if (resolveSource() === "mock") {
    throw new ApiError({
      code: "INVALID_TOKEN",
      message:
        "Newsletter confirmation links can only be redeemed against the live Quill backend in API mode.",
      status: 400,
      url: "/api/v1/newsletter/confirm",
    });
  }

  const http = options.http ?? apiClient;
  const raw = await http.post<unknown>(
    "/newsletter/confirm",
    { token: checked.token },
    { credentials: "include" }
  );

  if (
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    (raw as { status?: unknown }).status !== "active"
  ) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected confirmation response from Quill backend.",
      status: 500,
      url: "/api/v1/newsletter/confirm",
    });
  }

  const email =
    typeof (raw as { email?: unknown }).email === "string"
      ? (raw as { email: string }).email
      : undefined;

  return {
    status: "active",
    email,
    message:
      "Your Quill editorial briefing subscription is now active. Thank you for confirming.",
  };
}

export async function unsubscribeNewsletter(
  rawToken: string,
  options: {
    http?: NewsletterTokenHttpClient;
    resolveDataSource?: () => "mock" | "api";
  } = {}
): Promise<NewsletterTokenActionResult> {
  const checked = validateNewsletterToken(rawToken);
  if (!checked.valid || !checked.token) {
    throw new ApiError({
      code: "VALIDATION_ERROR",
      message:
        checked.message || "A valid newsletter unsubscribe token is required.",
      status: 400,
      url: "/api/v1/newsletter/unsubscribe",
    });
  }

  const resolveSource =
    options.resolveDataSource ?? resolveConfiguredDataSource;
  if (resolveSource() === "mock") {
    throw new ApiError({
      code: "INVALID_TOKEN",
      message:
        "Unsubscribe links can only be redeemed against the live Quill backend in API mode.",
      status: 400,
      url: "/api/v1/newsletter/unsubscribe",
    });
  }

  const http = options.http ?? apiClient;
  const raw = await http.post<unknown>(
    "/newsletter/unsubscribe",
    { token: checked.token },
    { credentials: "include" }
  );

  if (
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    (raw as { status?: unknown }).status !== "unsubscribed"
  ) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected unsubscribe response from Quill backend.",
      status: 500,
      url: "/api/v1/newsletter/unsubscribe",
    });
  }

  const email =
    typeof (raw as { email?: unknown }).email === "string"
      ? (raw as { email: string }).email
      : undefined;

  return {
    status: "unsubscribed",
    email,
    message:
      "You have been unsubscribed from Quill editorial briefings.",
  };
}
