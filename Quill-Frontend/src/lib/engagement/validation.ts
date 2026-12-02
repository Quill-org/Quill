import {
  ENGAGEMENT_CONTENT_TYPES,
  REPORT_REASONS,
  type EngagementContentType,
  type ReportReason,
  type SubmitReportInput,
} from "../../types/engagement.ts";

export const MAX_REPORT_EXPLANATION_LENGTH = 1000;

export const FORBIDDEN_ENGAGEMENT_FIELDS = [
  "userId",
  "readerId",
  "status",
  "reviewedBy",
  "moderationNotes",
  "id",
  "createdAt",
] as const;

const CONTENT_TYPE_SET = new Set<string>(ENGAGEMENT_CONTENT_TYPES);
const REPORT_REASON_SET = new Set<string>(REPORT_REASONS);

export interface EngagementValidationOutcome<
  T,
  F extends Record<string, string | undefined> = Record<
    string,
    string | undefined
  >,
> {
  valid: boolean;
  data?: T;
  message?: string;
  fieldErrors: F;
}

export interface ReportFieldErrors {
  [key: string]: string | undefined;
  reason?: string;
  explanation?: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function findForbiddenEngagementFields(payload: unknown): string[] {
  if (!isPlainRecord(payload)) return [];
  const forbidden = new Set<string>(FORBIDDEN_ENGAGEMENT_FIELDS);
  return Object.keys(payload).filter((key) => forbidden.has(key));
}

export function isValidEngagementContentType(
  raw: unknown
): raw is EngagementContentType {
  return typeof raw === "string" && CONTENT_TYPE_SET.has(raw);
}

export function isValidReportReason(raw: unknown): raw is ReportReason {
  return typeof raw === "string" && REPORT_REASON_SET.has(raw);
}

export function validateEngagementTarget(input: {
  contentType: unknown;
  contentId: unknown;
}): EngagementValidationOutcome<{
  contentType: EngagementContentType;
  contentId: string;
}> {
  const forbidden = findForbiddenEngagementFields(input);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: `Fields (${forbidden.join(", ")}) cannot be sent by the client.`,
      fieldErrors: {},
    };
  }

  if (!isValidEngagementContentType(input.contentType)) {
    return {
      valid: false,
      message: "Invalid engagement content type.",
      fieldErrors: { contentType: "Invalid content type." },
    };
  }

  const contentId =
    typeof input.contentId === "string" ? input.contentId.trim() : "";
  if (!contentId || contentId.length > 220) {
    return {
      valid: false,
      message: "Valid content identifier is required.",
      fieldErrors: { contentId: "Valid content identifier is required." },
    };
  }

  return {
    valid: true,
    data: { contentType: input.contentType, contentId },
    fieldErrors: {},
  };
}

export function validateReportInput(
  input: SubmitReportInput
): EngagementValidationOutcome<SubmitReportInput, ReportFieldErrors> {
  const forbidden = findForbiddenEngagementFields(input);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: `Fields (${forbidden.join(", ")}) cannot be provided when reporting content.`,
      fieldErrors: {},
    };
  }

  const targetCheck = validateEngagementTarget({
    contentType: input.contentType,
    contentId: input.contentId,
  });
  if (!targetCheck.valid || !targetCheck.data) {
    return {
      valid: false,
      message: targetCheck.message,
      fieldErrors: {},
    };
  }

  const fieldErrors: ReportFieldErrors = {};

  if (!isValidReportReason(input.reason)) {
    fieldErrors.reason = "Select a valid reason for this report.";
  }

  const trimmedExplanation =
    typeof input.explanation === "string" ? input.explanation.trim() : "";
  if (trimmedExplanation.length > MAX_REPORT_EXPLANATION_LENGTH) {
    fieldErrors.explanation = `Explanation must not exceed ${MAX_REPORT_EXPLANATION_LENGTH} characters.`;
  }

  const firstError = fieldErrors.reason || fieldErrors.explanation;
  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  return {
    valid: true,
    data: {
      contentType: targetCheck.data.contentType,
      contentId: targetCheck.data.contentId,
      reason: input.reason,
      ...(trimmedExplanation ? { explanation: trimmedExplanation } : {}),
    },
    fieldErrors: {},
  };
}
