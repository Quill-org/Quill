import crypto from "node:crypto";
import type { SQL } from "drizzle-orm";
import { validateSafeMarkdown } from "../markdown.ts";
import { canTransitionEditorialStatus } from "../validation/editorial.ts";
import { ContentServiceError } from "../../types/service.ts";
import {
  buildApproveSubmissionCteQuery,
  buildArchiveSubmissionCteQuery,
  buildBeginReviewCteQuery,
  buildPublishSubmissionCteQuery,
  buildReleaseReviewCteQuery,
  buildRequestRevisionsCteQuery,
  buildSubmitOrResubmitCteQuery,
  type AtomicBeginReviewResult,
  type AtomicReviewUpdateResult,
  type AtomicSubmissionResult,
  type EditorialTransitionExecutor,
} from "./atomic-transitions.ts";

export interface EditorialContentSnapshot {
  id: string;
  slug: string;
  title: string;
  summary: string;
  bodyMarkdown: string;
  status: string;
  createdByUserId: string | null;
  latestReviewerUserId: string | null;
}

export interface EditorialWorkflowActor {
  userId: string;
  role: string;
}

export interface EditorialWorkflowPorts extends EditorialTransitionExecutor {
  loadContentSnapshot(
    contentId: string,
    options?: { ownerUserId?: string }
  ): Promise<EditorialContentSnapshot | null>;
  logAuditEvent(params: {
    actorUserId: string;
    action: string;
    entityType: string;
    entityId: string;
    details?: Record<string, unknown>;
  }): Promise<void>;
  revalidatePublicPaths(paths: string[]): void;
  now?: () => Date;
}

export function assertSubmissionContentReady(snapshot: {
  title: string;
  summary: string;
  bodyMarkdown: string;
}) {
  if (snapshot.title.trim().length < 3) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Submission title must be at least 3 characters before review."
    );
  }
  if (snapshot.summary.trim().length < 10) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Submission summary must be at least 10 characters before review."
    );
  }
  if (snapshot.bodyMarkdown.trim().length < 20) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Submission body must be at least 20 characters before review."
    );
  }
  const mdCheck = validateSafeMarkdown(snapshot.bodyMarkdown);
  if (!mdCheck.valid) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      mdCheck.issues[0] ||
        "Submission Markdown contains unsafe URLs or unsupported HTML."
    );
  }
}

export function assertNotSelfReview(
  createdByUserId: string | null,
  actorUserId: string,
  actionLabel: string
) {
  if (createdByUserId && createdByUserId === actorUserId) {
    throw new ContentServiceError(
      "FORBIDDEN",
      `You cannot ${actionLabel} your own submission.`
    );
  }
}

async function runAtomicCte<TRow extends Record<string, unknown>>(
  ports: EditorialTransitionExecutor,
  query: SQL
): Promise<TRow | null> {
  const result = await ports.execute<TRow>(query);
  return result.rows[0] ?? null;
}

export async function executeSubmitDraft(
  ports: EditorialWorkflowPorts,
  actor: EditorialWorkflowActor,
  draftId: string,
  input: { writerNote?: string | null }
): Promise<{ contentId: string; roundNumber: number }> {
  const current = await ports.loadContentSnapshot(draftId, {
    ownerUserId: actor.userId,
  });
  if (!current) {
    throw new ContentServiceError("NOT_FOUND", "Draft not found.");
  }
  if (!canTransitionEditorialStatus(current.status, "submit")) {
    throw new ContentServiceError(
      "CONFLICT",
      current.status === "revision_requested"
        ? "This entry has requested revisions. Use the resubmit action after updating it."
        : `Cannot submit content from '${current.status}' status.`
    );
  }

  assertSubmissionContentReady(current);

  const now = ports.now ? ports.now() : new Date();
  const row = await runAtomicCte<AtomicSubmissionResult>(
    ports,
    buildSubmitOrResubmitCteQuery({
      contentId: draftId,
      userId: actor.userId,
      expectedStatus: "draft",
      reviewId: `edr_${crypto.randomUUID()}`,
      writerNote: input.writerNote?.trim() || null,
      now,
    })
  );

  if (!row?.content_id || !row?.review_id) {
    throw new ContentServiceError(
      "CONFLICT",
      "Draft status changed before submission completed."
    );
  }

  const roundNumber = Number(row.round_number ?? 1);
  await ports.logAuditEvent({
    actorUserId: actor.userId,
    action: "content.submitted",
    entityType: "content",
    entityId: draftId,
    details: { roundNumber },
  });

  return { contentId: row.content_id, roundNumber };
}

export async function executeResubmitDraft(
  ports: EditorialWorkflowPorts,
  actor: EditorialWorkflowActor,
  draftId: string,
  input: { writerNote?: string | null }
): Promise<{ contentId: string; roundNumber: number }> {
  const current = await ports.loadContentSnapshot(draftId, {
    ownerUserId: actor.userId,
  });
  if (!current) {
    throw new ContentServiceError("NOT_FOUND", "Draft not found.");
  }
  if (!canTransitionEditorialStatus(current.status, "resubmit")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Only content in 'revision_requested' status can be resubmitted (current status: '${current.status}').`
    );
  }

  assertSubmissionContentReady(current);

  const now = ports.now ? ports.now() : new Date();
  const row = await runAtomicCte<AtomicSubmissionResult>(
    ports,
    buildSubmitOrResubmitCteQuery({
      contentId: draftId,
      userId: actor.userId,
      expectedStatus: "revision_requested",
      reviewId: `edr_${crypto.randomUUID()}`,
      writerNote: input.writerNote?.trim() || null,
      now,
    })
  );

  if (!row?.content_id || !row?.review_id) {
    throw new ContentServiceError(
      "CONFLICT",
      "Content status changed before resubmission completed."
    );
  }

  const roundNumber = Number(row.round_number ?? 1);
  await ports.logAuditEvent({
    actorUserId: actor.userId,
    action: "content.resubmitted",
    entityType: "content",
    entityId: draftId,
    details: { roundNumber },
  });

  return { contentId: row.content_id, roundNumber };
}

export async function executeBeginReview(
  ports: EditorialWorkflowPorts,
  actor: EditorialWorkflowActor,
  submissionId: string
): Promise<{ contentId: string }> {
  const current = await ports.loadContentSnapshot(submissionId);
  if (!current || current.status === "draft") {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Editorial submission not found."
    );
  }

  assertNotSelfReview(current.createdByUserId, actor.userId, "review");

  if (!canTransitionEditorialStatus(current.status, "begin_review")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Cannot begin review from '${current.status}' status.`
    );
  }

  if (
    current.status === "in_review" &&
    current.latestReviewerUserId &&
    current.latestReviewerUserId !== actor.userId
  ) {
    throw new ContentServiceError(
      "CONFLICT",
      "This submission is already claimed for review by another editor."
    );
  }

  const now = ports.now ? ports.now() : new Date();
  const row = await runAtomicCte<AtomicBeginReviewResult>(
    ports,
    buildBeginReviewCteQuery({
      submissionId,
      actorUserId: actor.userId,
      fallbackReviewId: `edr_${crypto.randomUUID()}`,
      now,
    })
  );

  if (!row?.content_id) {
    throw new ContentServiceError(
      "CONFLICT",
      "Submission state or reviewer assignment changed before review started."
    );
  }

  await ports.logAuditEvent({
    actorUserId: actor.userId,
    action: "editorial.review_started",
    entityType: "content",
    entityId: submissionId,
    details: { fromStatus: row.from_status ?? current.status },
  });

  return { contentId: row.content_id };
}

export async function executeReleaseReview(
  ports: EditorialWorkflowPorts,
  actor: EditorialWorkflowActor,
  submissionId: string
): Promise<{ contentId: string }> {
  const current = await ports.loadContentSnapshot(submissionId);
  if (!current || current.status === "draft") {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Editorial submission not found."
    );
  }

  if (!canTransitionEditorialStatus(current.status, "release")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Only submissions in 'in_review' status can be released (current: '${current.status}').`
    );
  }

  const isAdmin = actor.role === "admin";
  if (
    current.latestReviewerUserId &&
    current.latestReviewerUserId !== actor.userId &&
    !isAdmin
  ) {
    throw new ContentServiceError(
      "FORBIDDEN",
      "Only the assigned reviewer or an administrator can release this review assignment."
    );
  }

  const row = await runAtomicCte<AtomicReviewUpdateResult>(
    ports,
    buildReleaseReviewCteQuery({
      submissionId,
      actorUserId: actor.userId,
      isAdmin,
    })
  );

  if (!row?.content_id) {
    throw new ContentServiceError(
      "CONFLICT",
      "Submission state or reviewer assignment changed before release completed."
    );
  }

  await ports.logAuditEvent({
    actorUserId: actor.userId,
    action: "editorial.review_released",
    entityType: "content",
    entityId: submissionId,
  });

  return { contentId: row.content_id };
}

export async function executeRequestRevisions(
  ports: EditorialWorkflowPorts,
  actor: EditorialWorkflowActor,
  submissionId: string,
  input: { feedback: string; internalNotes?: string | null }
): Promise<{ contentId: string; roundNumber: number }> {
  const current = await ports.loadContentSnapshot(submissionId);
  if (!current || current.status === "draft") {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Editorial submission not found."
    );
  }

  assertNotSelfReview(
    current.createdByUserId,
    actor.userId,
    "request revisions on"
  );

  if (!canTransitionEditorialStatus(current.status, "request_revision")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Begin reviewing this submission before requesting revisions (current status: '${current.status}').`
    );
  }

  const isAdmin = actor.role === "admin";
  if (
    current.latestReviewerUserId &&
    current.latestReviewerUserId !== actor.userId &&
    !isAdmin
  ) {
    throw new ContentServiceError(
      "CONFLICT",
      "This submission is assigned to another editor."
    );
  }

  const now = ports.now ? ports.now() : new Date();
  const row = await runAtomicCte<AtomicReviewUpdateResult>(
    ports,
    buildRequestRevisionsCteQuery({
      submissionId,
      actorUserId: actor.userId,
      isAdmin,
      feedback: input.feedback.trim(),
      internalNotes: input.internalNotes?.trim() || null,
      fallbackReviewId: `edr_${crypto.randomUUID()}`,
      now,
    })
  );

  if (!row?.content_id) {
    throw new ContentServiceError(
      "CONFLICT",
      "Submission state or reviewer assignment changed before revision request completed."
    );
  }

  const roundNumber = Number(row.round_number ?? 1);
  await ports.logAuditEvent({
    actorUserId: actor.userId,
    action: "editorial.revisions_requested",
    entityType: "content",
    entityId: submissionId,
    details: { roundNumber },
  });

  return { contentId: row.content_id, roundNumber };
}

export async function executeApproveSubmission(
  ports: EditorialWorkflowPorts,
  actor: EditorialWorkflowActor,
  submissionId: string,
  input: { feedback?: string | null; internalNotes?: string | null }
): Promise<{ contentId: string; roundNumber: number }> {
  const current = await ports.loadContentSnapshot(submissionId);
  if (!current || current.status === "draft") {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Editorial submission not found."
    );
  }

  assertNotSelfReview(current.createdByUserId, actor.userId, "approve");

  if (!canTransitionEditorialStatus(current.status, "approve")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Begin reviewing this submission before approving it (current status: '${current.status}').`
    );
  }

  assertSubmissionContentReady(current);

  const isAdmin = actor.role === "admin";
  if (
    current.latestReviewerUserId &&
    current.latestReviewerUserId !== actor.userId &&
    !isAdmin
  ) {
    throw new ContentServiceError(
      "CONFLICT",
      "This submission is assigned to another editor."
    );
  }

  const now = ports.now ? ports.now() : new Date();
  const row = await runAtomicCte<AtomicReviewUpdateResult>(
    ports,
    buildApproveSubmissionCteQuery({
      submissionId,
      actorUserId: actor.userId,
      isAdmin,
      feedback: input.feedback?.trim() || null,
      internalNotes: input.internalNotes?.trim() || null,
      fallbackReviewId: `edr_${crypto.randomUUID()}`,
      now,
    })
  );

  if (!row?.content_id) {
    throw new ContentServiceError(
      "CONFLICT",
      "Submission state or reviewer assignment changed before approval completed."
    );
  }

  const roundNumber = Number(row.round_number ?? 1);
  await ports.logAuditEvent({
    actorUserId: actor.userId,
    action: "editorial.approved",
    entityType: "content",
    entityId: submissionId,
    details: { roundNumber },
  });

  return { contentId: row.content_id, roundNumber };
}

export async function executePublishSubmission(
  ports: EditorialWorkflowPorts,
  actor: EditorialWorkflowActor,
  submissionId: string
): Promise<{ contentId: string }> {
  const current = await ports.loadContentSnapshot(submissionId);
  if (!current || current.status === "draft") {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Editorial submission not found."
    );
  }

  const isAdmin = actor.role === "admin";
  if (
    !isAdmin &&
    current.createdByUserId &&
    current.createdByUserId === actor.userId
  ) {
    throw new ContentServiceError(
      "FORBIDDEN",
      "Contributors cannot publish their own submissions."
    );
  }

  if (!canTransitionEditorialStatus(current.status, "publish")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Only approved submissions can be published (current status: '${current.status}').`
    );
  }

  assertSubmissionContentReady(current);

  const now = ports.now ? ports.now() : new Date();
  const row = await runAtomicCte<AtomicReviewUpdateResult>(
    ports,
    buildPublishSubmissionCteQuery({
      submissionId,
      actorUserId: actor.userId,
      isAdmin,
      now,
    })
  );

  if (!row?.content_id) {
    throw new ContentServiceError(
      "CONFLICT",
      "Submission status changed before publishing completed."
    );
  }

  ports.revalidatePublicPaths([`/articles/${current.slug}`]);
  await ports.logAuditEvent({
    actorUserId: actor.userId,
    action: "editorial.published",
    entityType: "content",
    entityId: submissionId,
    details: { slug: current.slug },
  });

  return { contentId: row.content_id };
}

export async function executeArchiveSubmission(
  ports: EditorialWorkflowPorts,
  actor: EditorialWorkflowActor,
  submissionId: string
): Promise<{ contentId: string }> {
  const current = await ports.loadContentSnapshot(submissionId);
  if (!current || current.status === "draft") {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Editorial submission not found."
    );
  }

  if (!canTransitionEditorialStatus(current.status, "archive")) {
    throw new ContentServiceError(
      "CONFLICT",
      `Only published content can be archived (current status: '${current.status}').`
    );
  }

  const row = await runAtomicCte<AtomicReviewUpdateResult>(
    ports,
    buildArchiveSubmissionCteQuery({ submissionId })
  );

  if (!row?.content_id) {
    throw new ContentServiceError(
      "CONFLICT",
      "Content status changed before archiving completed."
    );
  }

  ports.revalidatePublicPaths([`/articles/${current.slug}`]);
  await ports.logAuditEvent({
    actorUserId: actor.userId,
    action: "editorial.archived",
    entityType: "content",
    entityId: submissionId,
    details: { slug: current.slug },
  });

  return { contentId: row.content_id };
}
