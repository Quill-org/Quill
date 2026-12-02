import { isApiError } from "../api/errors.ts";

export type EngagementActionContext = "bookmark" | "favorite" | "report" | "list";

function defaultMessageForAction(action?: EngagementActionContext): string {
  switch (action) {
    case "bookmark":
      return "Unable to update bookmark right now. Please try again.";
    case "favorite":
      return "Unable to update favorite status right now. Please try again.";
    case "report":
      return "Unable to submit your report right now. Please try again.";
    case "list":
      return "Unable to load your saved content right now.";
    default:
      return "Unable to complete this action right now.";
  }
}

export function toSafeEngagementErrorMessage(
  error: unknown,
  action?: EngagementActionContext
): string {
  if (isApiError(error)) {
    if (error.code === "CONFIGURATION_ERROR") {
      return error.message;
    }

    if (error.status === 401 || error.code === "UNAUTHORIZED") {
      return "Please sign in to your reader account to continue.";
    }

    if (
      error.code === "EMAIL_NOT_VERIFIED" ||
      (error.status === 403 && error.message.toLowerCase().includes("verif"))
    ) {
      return "Verify your email address before saving or reporting content.";
    }

    if (error.status === 403 || error.code === "FORBIDDEN") {
      return "You do not have permission to perform this action.";
    }

    if (error.status === 404 || error.code === "NOT_FOUND") {
      return "This content item could not be found.";
    }

    if (error.status === 409 || error.code === "CONFLICT") {
      if (action === "report") {
        return "You have already submitted a pending report for this content item.";
      }
      if (action === "bookmark") {
        return "This item is already bookmarked.";
      }
      if (action === "favorite") {
        return "This item is already marked as favorite.";
      }
      return error.message || "This item has already been submitted.";
    }

    if (error.status === 429 || error.code === "RATE_LIMITED") {
      return action === "report"
        ? "You have submitted several reports recently. Please wait before submitting another."
        : "Too many requests right now. Please pause briefly and try again.";
    }

    if (error.code === "TIMEOUT_ERROR" || error.code === "NETWORK_ERROR") {
      return "Unable to reach Quill right now. Check your connection and try again.";
    }

    if (error.code === "VALIDATION_ERROR" || error.status === 400) {
      return error.message || defaultMessageForAction(action);
    }

    if (error.status && error.status >= 500) {
      return defaultMessageForAction(action);
    }
  }

  return defaultMessageForAction(action);
}
