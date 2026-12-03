import type {
  ContactSubmissionInput,
  ContactSubmissionResult,
  NewsletterSubscriptionInput,
  NewsletterSubscriptionResult,
} from "../../types/service.ts";
import { ApiError } from "./errors.ts";

export interface ContactFieldErrors {
  name?: string;
  email?: string;
  subject?: string;
  message?: string;
}

export interface ValidationOutcome<T, F = Record<string, string | undefined>> {
  valid: boolean;
  data?: T;
  message?: string;
  fieldErrors: F;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isValidEmailAddress(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed);
}

export function validateContactInput(
  input: ContactSubmissionInput
): ValidationOutcome<ContactSubmissionInput, ContactFieldErrors> {
  const name = (input.name ?? "").trim();
  const email = (input.email ?? "").trim();
  const subject = (input.subject ?? "").trim();
  const message = (input.message ?? "").trim();

  const fieldErrors: ContactFieldErrors = {};

  if (name.length < 2) {
    fieldErrors.name = "Enter your name (at least 2 characters).";
  } else if (name.length > 120) {
    fieldErrors.name = "Name must not exceed 120 characters.";
  }

  if (!isValidEmailAddress(email)) {
    fieldErrors.email = "Enter a valid email address.";
  }

  if (subject.length < 3) {
    fieldErrors.subject = "Enter a subject (at least 3 characters).";
  } else if (subject.length > 180) {
    fieldErrors.subject = "Subject must not exceed 180 characters.";
  }

  if (message.length < 10) {
    fieldErrors.message = "Message must be at least 10 characters.";
  } else if (message.length > 4000) {
    fieldErrors.message = "Message must not exceed 4000 characters.";
  }

  const firstError =
    fieldErrors.name ||
    fieldErrors.email ||
    fieldErrors.subject ||
    fieldErrors.message;

  if (firstError) {
    return {
      valid: false,
      message: firstError,
      fieldErrors,
    };
  }

  return {
    valid: true,
    data: { name, email: email.toLowerCase(), subject, message },
    fieldErrors: {},
  };
}

export function validateNewsletterInput(
  input: NewsletterSubscriptionInput
): ValidationOutcome<NewsletterSubscriptionInput, { email?: string }> {
  const email = (input.email ?? "").trim();
  if (!isValidEmailAddress(email)) {
    return {
      valid: false,
      message: "Enter a valid email address.",
      fieldErrors: { email: "Enter a valid email address." },
    };
  }
  return {
    valid: true,
    data: { email: email.toLowerCase() },
    fieldErrors: {},
  };
}

export function mapBackendContactResponse(
  rawPayload: unknown,
  requestUrl = "/api/v1/contact"
): ContactSubmissionResult {
  if (
    !isRecord(rawPayload) ||
    typeof rawPayload.id !== "string" ||
    !rawPayload.id.trim() ||
    typeof rawPayload.message !== "string" ||
    !rawPayload.message.trim()
  ) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected contact submission response received from backend.",
      status: null,
      url: requestUrl,
    });
  }

  return {
    id: rawPayload.id.trim(),
    message: rawPayload.message.trim(),
  };
}

export function mapBackendNewsletterResponse(
  rawPayload: unknown,
  requestUrl = "/api/v1/newsletter/subscribe"
): NewsletterSubscriptionResult {
  if (
    !isRecord(rawPayload) ||
    rawPayload.accepted !== true ||
    rawPayload.status !== "pending_verification" ||
    typeof rawPayload.emailDeliveryConfigured !== "boolean" ||
    typeof rawPayload.message !== "string" ||
    !rawPayload.message.trim()
  ) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Unexpected newsletter subscription response received from backend.",
      status: null,
      url: requestUrl,
    });
  }

  return {
    accepted: true,
    status: "pending_verification",
    emailDeliveryConfigured: rawPayload.emailDeliveryConfigured,
    message: rawPayload.message.trim(),
  };
}

export function toSafeContactErrorMessage(error: {
  code?: string;
  message?: string;
}): string {
  switch (error.code) {
    case "VALIDATION_ERROR":
      return (
        error.message?.trim() ||
        "Please check all contact form fields and try again."
      );
    case "RATE_LIMITED":
      return "Too many messages were sent recently. Please wait a few minutes before submitting again.";
    case "CONFIGURATION_ERROR":
      return "The contact submission service is not configured yet.";
    case "TIMEOUT_ERROR":
      return "The contact request timed out. Please try again in a moment.";
    case "NETWORK_ERROR":
      return "Unable to reach the editorial desk right now. Please check your connection and try again.";
    case "INVALID_RESPONSE":
      return "The editorial desk returned an unexpected response format.";
    default:
      return "Your message could not be delivered right now. Please try again shortly.";
  }
}

export function toSafeNewsletterErrorMessage(error: {
  code?: string;
  message?: string;
}): string {
  switch (error.code) {
    case "VALIDATION_ERROR":
      return error.message?.trim() || "Enter a valid email address.";
    case "RATE_LIMITED":
      return "Too many subscription attempts recently. Please try again in a few minutes.";
    case "CONFIGURATION_ERROR":
      return "Newsletter subscription is not configured yet.";
    case "SERVICE_UNAVAILABLE":
      return "Newsletter confirmation email could not be delivered right now. Please try again shortly.";
    case "TIMEOUT_ERROR":
      return "The subscription request timed out. Please try again shortly.";
    case "NETWORK_ERROR":
      return "Unable to reach the newsletter service right now. Please check your connection.";
    case "INVALID_RESPONSE":
      return "The newsletter service returned an unexpected response format.";
    default:
      return "Subscription could not be processed right now. Please try again shortly.";
  }
}
