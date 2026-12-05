import { z } from "zod";
import type { ContentWorkflowStatus } from "../../types/domain.ts";
import { findForbiddenFields, WRITER_CONTENT_TYPES } from "./writer.ts";

export const EDITORIAL_WORKFLOW_STATUSES: readonly ContentWorkflowStatus[] = [
  "draft",
  "submitted",
  "in_review",
  "revision_requested",
  "approved",
  "published",
  "archived",
] as const;

export const EDITORIAL_QUEUE_STATUS_FILTERS = [
  "all",
  "submitted",
  "in_review",
  "revision_requested",
  "approved",
  "published",
  "archived",
] as const;

export type EditorialQueueStatusFilter =
  (typeof EDITORIAL_QUEUE_STATUS_FILTERS)[number];

export type EditorialWorkflowAction =
  | "submit"
  | "resubmit"
  | "begin_review"
  | "release"
  | "request_revision"
  | "approve"
  | "publish"
  | "archive";

const ALLOWED_TRANSITIONS: Record<
  EditorialWorkflowAction,
  { from: readonly string[]; to: ContentWorkflowStatus }
> = {
  submit: { from: ["draft"], to: "submitted" },
  resubmit: { from: ["revision_requested"], to: "submitted" },
  begin_review: { from: ["submitted", "in_review"], to: "in_review" },
  release: { from: ["in_review"], to: "submitted" },
  request_revision: { from: ["in_review"], to: "revision_requested" },
  approve: { from: ["in_review"], to: "approved" },
  publish: { from: ["approved"], to: "published" },
  archive: { from: ["published"], to: "archived" },
};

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

export const MAX_EDITORIAL_PAGE_SIZE = 50;
export const DEFAULT_EDITORIAL_PAGE_SIZE = 20;
export const MAX_EDITORIAL_PAGE = 10_000;

export function getExpectedTransition(action: EditorialWorkflowAction): {
  from: readonly string[];
  to: ContentWorkflowStatus;
} {
  return ALLOWED_TRANSITIONS[action];
}

export function canTransitionEditorialStatus(
  currentStatus: string,
  action: EditorialWorkflowAction
): boolean {
  return ALLOWED_TRANSITIONS[action].from.includes(currentStatus);
}

export function isWriterEditableStatus(status: string): boolean {
  return status === "draft" || status === "revision_requested";
}

export function isEditorialQueueVisibleStatus(status: string): boolean {
  return status !== "draft";
}

export const writerSubmitBodySchema = z
  .object({
    writerNote: z
      .string()
      .trim()
      .max(500, "Submission note must not exceed 500 characters.")
      .optional()
      .nullable(),
  })
  .strict();

export const editorialDecisionFeedbackSchema = z
  .object({
    feedback: z
      .string()
      .trim()
      .min(10, "Provide actionable editorial feedback (at least 10 characters).")
      .max(2000, "Feedback must not exceed 2000 characters."),
    internalNotes: z
      .string()
      .trim()
      .max(2000, "Internal editorial notes must not exceed 2000 characters.")
      .optional()
      .nullable(),
  })
  .strict();

export const editorialApproveBodySchema = z
  .object({
    feedback: z
      .string()
      .trim()
      .max(2000, "Feedback must not exceed 2000 characters.")
      .optional()
      .nullable(),
    internalNotes: z
      .string()
      .trim()
      .max(2000, "Internal editorial notes must not exceed 2000 characters.")
      .optional()
      .nullable(),
  })
  .strict();

export const editorialEmptyActionBodySchema = z.object({}).strict();

function nonEmptyParam(
  searchParams: URLSearchParams,
  key: string
): string | undefined {
  const raw = searchParams.get(key);
  if (raw === null) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function positiveIntSchema(fieldName: string, max: number) {
  return z
    .string()
    .regex(/^\d+$/, `${fieldName} must be a positive whole number.`)
    .transform((value) => Number(value))
    .refine(
      (value) => Number.isSafeInteger(value) && value >= 1 && value <= max,
      `${fieldName} must be between 1 and ${max}.`
    );
}

const editorialQueueQuerySchema = z.object({
  status: z.enum(EDITORIAL_QUEUE_STATUS_FILTERS).default("all"),
  type: z.enum(["all", ...WRITER_CONTENT_TYPES]).default("all"),
  assignedToMe: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  q: z.string().trim().max(160, "Search query is too long.").optional(),
  page: positiveIntSchema("page", MAX_EDITORIAL_PAGE).default(1),
  pageSize: positiveIntSchema("pageSize", MAX_EDITORIAL_PAGE_SIZE).default(
    DEFAULT_EDITORIAL_PAGE_SIZE
  ),
});

export interface ParsedEditorialQueueQuery {
  status: EditorialQueueStatusFilter;
  type: "all" | (typeof WRITER_CONTENT_TYPES)[number];
  assignedToMe: boolean;
  q?: string;
  page: number;
  pageSize: number;
}

export function parseEditorialQueueQuery(
  searchParams: URLSearchParams
):
  | { success: true; data: ParsedEditorialQueueQuery }
  | { success: false; message: string; details: unknown } {
  const parsed = editorialQueueQuerySchema.safeParse({
    status: nonEmptyParam(searchParams, "status"),
    type: nonEmptyParam(searchParams, "type"),
    assignedToMe: nonEmptyParam(searchParams, "assignedToMe"),
    q: nonEmptyParam(searchParams, "q"),
    page: nonEmptyParam(searchParams, "page"),
    pageSize: nonEmptyParam(searchParams, "pageSize"),
  });
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ||
        "Invalid editorial queue query parameters.",
      details: parsed.error.flatten(),
    };
  }
  return {
    success: true,
    data: parsed.data,
  };
}

export function findForbiddenEditorialFields(payload: unknown): string[] {
  return findForbiddenFields(payload, FORBIDDEN_EDITORIAL_ACTION_FIELDS);
}
