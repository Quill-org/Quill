import { isApiError } from "../api/errors.ts";

export type WriterActionContext =
  | "list"
  | "load"
  | "create"
  | "save"
  | "delete"
  | "submit"
  | "resubmit"
  | "profile";

function defaultMessageForContext(context?: WriterActionContext): string {
  switch (context) {
    case "list":
      return "Unable to load your drafts right now.";
    case "load":
      return "Unable to open this draft right now.";
    case "create":
      return "Unable to create your draft right now. Please try again.";
    case "save":
      return "Unable to save your changes right now. Please try again.";
    case "delete":
      return "Unable to delete this draft right now. Please try again.";
    case "submit":
      return "Unable to submit this draft for review right now.";
    case "resubmit":
      return "Unable to resubmit this revision for review right now.";
    case "profile":
      return "Unable to update your writer profile right now.";
    default:
      return "Unable to complete this writer workspace request.";
  }
}

export function toSafeWriterErrorMessage(
  error: unknown,
  context?: WriterActionContext
): string {
  if (isApiError(error)) {
    if (error.code === "CONFIGURATION_ERROR") {
      return error.message;
    }

    if (error.status === 401 || error.code === "UNAUTHORIZED") {
      return "Please sign in with an authorized writer account to continue.";
    }

    if (
      error.code === "EMAIL_NOT_VERIFIED" ||
      (error.status === 403 && error.message.toLowerCase().includes("verif"))
    ) {
      return "Verify your email address before creating or editing writer drafts.";
    }

    if (error.status === 403 || error.code === "FORBIDDEN") {
      return "Your account does not have writer permissions to access this workspace.";
    }

    if (error.status === 404 || error.code === "NOT_FOUND") {
      return "This draft could not be found in your writer workspace.";
    }

    if (error.status === 409 || error.code === "CONFLICT") {
      return (
        error.message ||
        "This update conflicts with the current draft state or slug."
      );
    }

    if (error.status === 429 || error.code === "RATE_LIMITED") {
      return "You are making writer requests very quickly. Please wait a moment and try again.";
    }

    if (error.code === "TIMEOUT_ERROR" || error.code === "NETWORK_ERROR") {
      return "Unable to reach Quill right now. Check your connection and try again.";
    }

    if (error.code === "VALIDATION_ERROR" || error.status === 400) {
      return error.message || defaultMessageForContext(context);
    }

    if (error.status && error.status >= 500) {
      return defaultMessageForContext(context);
    }
  }

  return defaultMessageForContext(context);
}
