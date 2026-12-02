import { isApiError } from "../api/errors.ts";

export type EditorialActionContext =
  | "queue"
  | "load"
  | "begin_review"
  | "release"
  | "request_revisions"
  | "approve"
  | "publish"
  | "archive"
  | "history";

function defaultMessageForContext(context?: EditorialActionContext): string {
  switch (context) {
    case "queue":
      return "Unable to load the editorial queue right now.";
    case "load":
      return "Unable to load this editorial submission right now.";
    case "begin_review":
      return "Unable to claim or begin reviewing this submission.";
    case "release":
      return "Unable to release this review assignment right now.";
    case "request_revisions":
      return "Unable to submit revision feedback right now.";
    case "approve":
      return "Unable to approve this submission right now.";
    case "publish":
      return "Unable to publish this submission right now.";
    case "archive":
      return "Unable to archive this content item right now.";
    case "history":
      return "Unable to load editorial review history.";
    default:
      return "Unable to complete this editorial action.";
  }
}

export function toSafeEditorialErrorMessage(
  error: unknown,
  context?: EditorialActionContext
): string {
  if (isApiError(error)) {
    if (error.code === "CONFIGURATION_ERROR") {
      return error.message;
    }

    if (error.status === 401 || error.code === "UNAUTHORIZED") {
      return "Please sign in with an authorized editor account to continue.";
    }

    if (
      error.code === "EMAIL_NOT_VERIFIED" ||
      (error.status === 403 && error.message.toLowerCase().includes("verif"))
    ) {
      return "Verify your email address before performing editorial review actions.";
    }

    if (error.status === 403 || error.code === "FORBIDDEN") {
      if (
        error.message.toLowerCase().includes("own") ||
        error.message.toLowerCase().includes("assigned reviewer")
      ) {
        return error.message;
      }
      return "Your account does not have editorial permissions for this action.";
    }

    if (error.status === 404 || error.code === "NOT_FOUND") {
      return "This submission could not be found in the editorial workflow.";
    }

    if (error.status === 409 || error.code === "CONFLICT") {
      return (
        error.message ||
        "This submission state changed before your action could complete."
      );
    }

    if (error.status === 429 || error.code === "RATE_LIMITED") {
      return "Too many editorial actions right now. Please pause briefly and try again.";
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
