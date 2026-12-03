import { isApiError } from "../api/errors.ts";

export type AdminActionContext =
  | "dashboard"
  | "users"
  | "user_detail"
  | "role_update"
  | "status_update"
  | "content_list"
  | "content_update"
  | "audit_log"
  | "settings_load"
  | "settings_update";

function defaultMessageForContext(context?: AdminActionContext): string {
  switch (context) {
    case "dashboard":
      return "Unable to load administration overview metrics right now.";
    case "users":
      return "Unable to load user directory right now.";
    case "user_detail":
      return "Unable to load this account record right now.";
    case "role_update":
      return "Unable to update this user's role right now.";
    case "status_update":
      return "Unable to update this account's status right now.";
    case "content_list":
      return "Unable to load administrative content items right now.";
    case "content_update":
      return "Unable to save content changes right now.";
    case "audit_log":
      return "Unable to load the audit log right now.";
    case "settings_load":
      return "Unable to load site settings right now.";
    case "settings_update":
      return "Unable to save site settings right now.";
    default:
      return "Unable to complete this administrative action.";
  }
}

export function toSafeAdminErrorMessage(
  error: unknown,
  context?: AdminActionContext
): string {
  if (isApiError(error)) {
    if (error.code === "CONFIGURATION_ERROR") {
      return error.message;
    }

    if (error.status === 401 || error.code === "UNAUTHORIZED") {
      return "Please sign in with an authorized administrator account to continue.";
    }

    if (
      error.code === "EMAIL_NOT_VERIFIED" ||
      (error.status === 403 && error.message.toLowerCase().includes("verif"))
    ) {
      return "Verify your email address before performing administrative actions.";
    }

    if (error.status === 403 || error.code === "FORBIDDEN") {
      if (
        error.message.toLowerCase().includes("own") ||
        error.message.toLowerCase().includes("self") ||
        error.message.toLowerCase().includes("suspended")
      ) {
        return error.message;
      }
      return "Administrator privileges are required for this action.";
    }

    if (error.status === 404 || error.code === "NOT_FOUND") {
      return error.message || "The requested record could not be found.";
    }

    if (error.status === 409 || error.code === "CONFLICT") {
      return (
        error.message ||
        "A conflicting administrative state prevented this update."
      );
    }

    if (error.status === 429 || error.code === "RATE_LIMITED") {
      return "Too many administrative requests right now. Please pause briefly and try again.";
    }

    if (error.status === 400 || error.code === "VALIDATION_ERROR") {
      return error.message || defaultMessageForContext(context);
    }

    if (error.code === "NETWORK_ERROR" || error.code === "TIMEOUT") {
      return "Network error while contacting Quill administration APIs. Please try again.";
    }

    if (
      (error.status !== null && error.status >= 500) ||
      error.code === "INTERNAL_ERROR"
    ) {
      return defaultMessageForContext(context);
    }

    return error.message || defaultMessageForContext(context);
  }

  return defaultMessageForContext(context);
}
