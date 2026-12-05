import { isApiError } from "../api/errors.ts";

export type AuthErrorContext =
  | "sign-in"
  | "sign-up"
  | "oauth"
  | "session"
  | "profile"
  | "password"
  | "verify"
  | "reset";

function defaultMessageForContext(context?: AuthErrorContext): string {
  switch (context) {
    case "sign-in":
      return "Unable to sign in right now. Please try again.";
    case "sign-up":
      return "Unable to complete registration right now. Please try again.";
    case "oauth":
      return "Unable to start Google Sign-In right now. Please try again.";
    case "session":
      return "Unable to verify your session right now. Please refresh and try again.";
    case "profile":
      return "Unable to update your account profile right now.";
    case "password":
      return "Unable to update your password right now.";
    case "verify":
      return "Unable to verify this email link right now.";
    case "reset":
      return "Unable to complete the password reset right now.";
    default:
      return "Unable to complete this authentication request right now.";
  }
}

export function isEmailNotVerifiedError(error: unknown): boolean {
  if (!isApiError(error)) return false;
  const code = error.code.toUpperCase();
  const message = error.message.toLowerCase();
  return (
    code === "EMAIL_NOT_VERIFIED" ||
    (error.status === 403 && message.includes("verif"))
  );
}

export function isSuspendedAccountError(error: unknown): boolean {
  if (!isApiError(error)) return false;
  const code = error.code.toUpperCase();
  const message = error.message.toLowerCase();
  return (
    code === "USER_BANNED" ||
    code === "BANNED" ||
    (error.status === 403 &&
      (message.includes("suspended") || message.includes("banned")))
  );
}

/**
 * Maps API and runtime failures into visitor-safe auth messages without exposing
 * internal stack details, raw verification tokens, or sensitive database output.
 */
export function toSafeAuthErrorMessage(
  error: unknown,
  context?: AuthErrorContext
): string {
  if (isApiError(error)) {
    if (error.code === "CONFIGURATION_ERROR") {
      return error.message;
    }

    if (error.code === "RATE_LIMITED" || error.status === 429) {
      return "Too many attempts. Please wait a few minutes and try again.";
    }

    if (
      error.code === "GOOGLE_OAUTH_NOT_CONFIGURED" ||
      error.code === "PROVIDER_NOT_FOUND"
    ) {
      return "Google Sign-In is not configured on the server yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or sign in with email.";
    }

    if (
      error.code === "EMAIL_DELIVERY_FAILED" ||
      error.code === "SERVICE_UNAVAILABLE" ||
      error.status === 503
    ) {
      return "Transactional email delivery is temporarily unavailable. Please try again shortly.";
    }

    if (error.code === "TIMEOUT_ERROR" || error.code === "NETWORK_ERROR") {
      return "Unable to reach Quill authentication right now. Check your connection and try again.";
    }

    if (isSuspendedAccountError(error)) {
      return "This account has been suspended. Contact the Quill editorial team if you believe this is an error.";
    }

    if (isEmailNotVerifiedError(error)) {
      return "Please verify your email address before continuing.";
    }

    const upperCode = error.code.toUpperCase();
    const lowerMessage = error.message.toLowerCase();

    if (
      upperCode === "INVALID_EMAIL_OR_PASSWORD" ||
      upperCode === "INVALID_CREDENTIALS" ||
      (context === "sign-in" && error.status === 401)
    ) {
      return "Incorrect email address or password.";
    }

    if (
      upperCode === "INVALID_TOKEN" ||
      upperCode === "TOKEN_EXPIRED" ||
      upperCode === "EXPIRED_TOKEN" ||
      ((context === "verify" || context === "reset") &&
        (lowerMessage.includes("token") || lowerMessage.includes("expired")))
    ) {
      return "This link is invalid or has expired. Request a new one to continue.";
    }

    if (upperCode === "INVALID_PASSWORD") {
      return "Current password is incorrect.";
    }

    if (error.status === 401) {
      return "Your session has expired. Please sign in again.";
    }

    if (error.status === 403) {
      return "You do not have permission to perform this action.";
    }

    if (
      error.code === "VALIDATION_ERROR" ||
      error.status === 400 ||
      error.status === 422
    ) {
      return error.message || defaultMessageForContext(context);
    }

    if (error.status && error.status >= 500) {
      return defaultMessageForContext(context);
    }
  }

  return defaultMessageForContext(context);
}
