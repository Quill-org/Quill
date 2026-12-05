import {
  editorialClient,
  toSafeEditorialErrorMessage,
  type QuillEditorialClient,
} from "../editorial/index.ts";
import type { EditorialSubmission } from "../../types/editorial.ts";

/**
 * Transitions a submitted/in_review/approved write-up forward cleanly in one step.
 * Automatically begins editorial review from `submitted` before approving or publishing.
 */
export async function approveWriteUp(
  submissionId: string,
  currentStatus: string,
  options: {
    publishNow?: boolean;
    note?: string;
    client?: QuillEditorialClient;
  } = {}
): Promise<EditorialSubmission> {
  const client = options.client ?? editorialClient;
  const publishNow = options.publishNow ?? true;
  const feedback = options.note?.trim() || "Approved via console review.";

  if (currentStatus === "approved") {
    return client.publishSubmission(submissionId);
  }

  if (currentStatus === "submitted") {
    await client.beginReview(submissionId);
  }

  const approved = await client.approveSubmission(submissionId, {
    feedback,
  });

  if (publishNow) {
    return client.publishSubmission(submissionId);
  }

  return approved;
}

/**
 * Denies / returns a write-up to the contributor with clear actionable feedback.
 * Automatically begins editorial review if the write-up is still in `submitted` status.
 */
export async function denyWriteUp(
  submissionId: string,
  currentStatus: string,
  feedback: string,
  client: QuillEditorialClient = editorialClient
): Promise<EditorialSubmission> {
  const trimmed = feedback.trim();
  if (trimmed.length < 10) {
    throw new Error(
      "Provide a brief reason for denying this write-up (at least 10 characters)."
    );
  }

  if (currentStatus === "submitted") {
    await client.beginReview(submissionId);
  }

  return client.requestRevisions(submissionId, {
    feedback: trimmed,
  });
}

/**
 * Archives a currently published article out of public feeds.
 */
export async function unpublishWriteUp(
  submissionId: string,
  client: QuillEditorialClient = editorialClient
): Promise<EditorialSubmission> {
  return client.archiveSubmission(submissionId);
}

export function formatReviewActionError(
  err: unknown,
  fallback = "Could not complete review action."
): string {
  if (err instanceof Error && err.message && !("status" in err)) {
    return err.message;
  }
  return toSafeEditorialErrorMessage(err, "approve") || fallback;
}
