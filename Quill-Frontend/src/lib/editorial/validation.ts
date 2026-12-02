import type { AuthRole } from "../../types/auth.ts";
import type {
  EditorialApproveInput,
  EditorialRevisionRequestInput,
  EditorialStatusFilter,
} from "../../types/editorial.ts";

export const EDITORIAL_STATUS_FILTERS: readonly EditorialStatusFilter[] = [
  "all",
  "submitted",
  "in_review",
  "revision_requested",
  "approved",
  "published",
  "archived",
] as const;

export const FORBIDDEN_EDITORIAL_ACTION_FIELDS = [
  "status",
  "publishedAt",
  "scheduledFor",
  "reviewerUserId",
  "approvedByUserId",
  "publishedByUserId",
  "writerUserId",
  "createdByUserId",
  "authorId",
  "role",
  "permissions",
  "id",
] as const;

export function isAuthorizedEditorialRole(
  role: AuthRole | string | null | undefined
): boolean {
  return role === "editor" || role === "admin";
}

function hasForbiddenEditorialFields(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const forbidden = new Set<string>(FORBIDDEN_EDITORIAL_ACTION_FIELDS);
  const found = Object.keys(payload).filter((key) => forbidden.has(key));
  return found.length > 0
    ? `Unsupported fields cannot be set directly: ${found.join(", ")}.`
    : null;
}

export function validateRevisionFeedbackInput(
  input: EditorialRevisionRequestInput
): {
  valid: boolean;
  message?: string;
  fieldErrors: Partial<Record<"feedback" | "internalNotes", string>>;
  data?: EditorialRevisionRequestInput;
} {
  const forbiddenMsg = hasForbiddenEditorialFields(input);
  if (forbiddenMsg) {
    return { valid: false, message: forbiddenMsg, fieldErrors: {} };
  }

  const fieldErrors: Partial<Record<"feedback" | "internalNotes", string>> = {};
  const feedback =
    typeof input.feedback === "string" ? input.feedback.trim() : "";
  if (feedback.length < 10 || feedback.length > 2000) {
    fieldErrors.feedback =
      "Provide clear writer-visible feedback (10 to 2000 characters).";
  }

  const internalNotes =
    typeof input.internalNotes === "string" ? input.internalNotes.trim() : "";
  if (internalNotes.length > 2000) {
    fieldErrors.internalNotes =
      "Internal editorial notes must not exceed 2000 characters.";
  }

  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  return {
    valid: true,
    fieldErrors: {},
    data: {
      feedback,
      ...(internalNotes ? { internalNotes } : {}),
    },
  };
}

export function validateApproveInput(input: EditorialApproveInput = {}): {
  valid: boolean;
  message?: string;
  fieldErrors: Partial<Record<"feedback" | "internalNotes", string>>;
  data?: EditorialApproveInput;
} {
  const forbiddenMsg = hasForbiddenEditorialFields(input);
  if (forbiddenMsg) {
    return { valid: false, message: forbiddenMsg, fieldErrors: {} };
  }

  const fieldErrors: Partial<Record<"feedback" | "internalNotes", string>> = {};
  const feedback =
    typeof input.feedback === "string" ? input.feedback.trim() : "";
  if (feedback.length > 2000) {
    fieldErrors.feedback = "Feedback must not exceed 2000 characters.";
  }

  const internalNotes =
    typeof input.internalNotes === "string" ? input.internalNotes.trim() : "";
  if (internalNotes.length > 2000) {
    fieldErrors.internalNotes =
      "Internal editorial notes must not exceed 2000 characters.";
  }

  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  return {
    valid: true,
    fieldErrors: {},
    data: {
      ...(feedback ? { feedback } : {}),
      ...(internalNotes ? { internalNotes } : {}),
    },
  };
}
