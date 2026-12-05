"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Archive,
  ArrowLeft,
  CheckCircle,
  ExternalLink,
  History,
  MessageSquareWarning,
  PlayCircle,
  Send,
  Unlock,
} from "lucide-react";
import {
  editorialClient,
  toSafeEditorialErrorMessage,
  validateApproveInput,
  validateRevisionFeedbackInput,
  type EditorialActionContext,
} from "@/lib/editorial";
import { isSafeHttpUrl } from "@/lib/writer";
import { isApiError } from "@/lib/api";
import type { EditorialSubmission } from "@/types/editorial";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { useAuth } from "../AuthProvider";
import { MarkdownArticle } from "../MarkdownArticle";
import { formatEditorialStatusLabel } from "./EditorialDashboard";

interface EditorialReviewWorkspaceProps {
  submissionId: string;
}

function formatDateTime(raw: string | null): string {
  if (!raw) return "—";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(parsed);
}

export function EditorialReviewWorkspace({
  submissionId,
}: EditorialReviewWorkspaceProps) {
  const { user, refreshSession } = useAuth();

  const [submission, setSubmission] = useState<EditorialSubmission | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [feedbackInput, setFeedbackInput] = useState("");
  const [internalNotesInput, setInternalNotesInput] = useState("");
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const mutatingRef = useRef(false);

  useEffect(() => {
    let active = true;
    editorialClient
      .getSubmission(submissionId)
      .then((data) => {
        if (!active) return;
        setSubmission(data);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (isApiError(err) && (err.status === 401 || err.status === 403)) {
          void refreshSession({ authoritative: true });
        }
        setLoadError(toSafeEditorialErrorMessage(err, "load"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshSession, reloadNonce, submissionId]);

  async function runAction(
    label: string,
    context: EditorialActionContext,
    fn: () => Promise<EditorialSubmission>,
    successMsg: string
  ) {
    if (mutatingRef.current) return;
    mutatingRef.current = true;
    setActiveAction(label);
    setActionError(null);
    setActionSuccess(null);
    setFeedbackError(null);

    try {
      const updated = await fn();
      setSubmission(updated);
      setFeedbackInput("");
      setInternalNotesInput("");
      setConfirmPublish(false);
      setConfirmArchive(false);
      setActionSuccess(successMsg);
    } catch (err) {
      if (isApiError(err) && (err.status === 401 || err.status === 403)) {
        void refreshSession({ authoritative: true });
      }
      setActionError(toSafeEditorialErrorMessage(err, context));
    } finally {
      mutatingRef.current = false;
      setActiveAction(null);
    }
  }

  function handleRequestRevisions() {
    const check = validateRevisionFeedbackInput({
      feedback: feedbackInput,
      internalNotes: internalNotesInput,
    });
    if (!check.valid || !check.data) {
      setFeedbackError(
        check.fieldErrors.feedback ||
          check.fieldErrors.internalNotes ||
          check.message ||
          "Please provide feedback before requesting revisions."
      );
      return;
    }

    void runAction(
      "request_revisions",
      "request_revisions",
      () => editorialClient.requestRevisions(submissionId, check.data!),
      "Revisions requested and writer-visible feedback recorded."
    );
  }

  function handleApprove() {
    const check = validateApproveInput({
      feedback: feedbackInput,
      internalNotes: internalNotesInput,
    });
    if (!check.valid || !check.data) {
      setFeedbackError(
        check.fieldErrors.feedback ||
          check.fieldErrors.internalNotes ||
          check.message ||
          "Please verify approval notes."
      );
      return;
    }

    void runAction(
      "approve",
      "approve",
      () => editorialClient.approveSubmission(submissionId, check.data),
      "Submission approved and ready for editorial publication."
    );
  }

  if (loading) {
    return <LoadingState message="Loading editorial submission..." />;
  }

  if (loadError || !submission) {
    return (
      <ErrorState
        title="Unable to load submission"
        message={loadError || "Submission details could not be retrieved."}
        onRetry={() => {
          setLoadError(null);
          setLoading(true);
          setReloadNonce((prev) => prev + 1);
        }}
      />
    );
  }

  const isSelfAuthored = Boolean(
    user?.id && submission.writerUser?.id && submission.writerUser.id === user.id
  );
  const isAssignedToCurrentUser = Boolean(
    user?.id &&
      submission.assignedReviewer?.id &&
      submission.assignedReviewer.id === user.id
  );
  const isAssignedToOtherEditor = Boolean(
    submission.assignedReviewer &&
      user?.id &&
      submission.assignedReviewer.id !== user.id
  );
  const isAdmin = user?.role === "admin";

  const canBeginOrClaim =
    !isSelfAuthored &&
    (submission.status === "submitted" ||
      (submission.status === "in_review" && !submission.assignedReviewer));

  const canRelease =
    submission.status === "in_review" &&
    (isAssignedToCurrentUser || (Boolean(submission.assignedReviewer) && isAdmin));

  const canMakeDecision =
    !isSelfAuthored &&
    submission.status === "in_review" &&
    (!isAssignedToOtherEditor || isAdmin);

  const canPublish =
    submission.status === "approved" && (!isSelfAuthored || isAdmin);

  const canArchive = submission.status === "published";

  const safeCoverUrl =
    submission.coverImageUrl && isSafeHttpUrl(submission.coverImageUrl)
      ? submission.coverImageUrl
      : null;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="border border-[#E5E7EB] bg-[#FFFFFF] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/editorial"
            className="inline-flex items-center gap-1.5 border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-[13px] font-medium text-[#111827] hover:border-[#111827] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Queue</span>
          </Link>
          <span className="border border-[#111827] bg-[#111827] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#FFFFFF]">
            {formatEditorialStatusLabel(submission.status)}
          </span>
          {submission.assignedReviewer && (
            <span className="border border-[#C7D2FE] bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-medium text-[#3730A3]">
              Assigned: {submission.assignedReviewer.name}
            </span>
          )}
        </div>

        <div className="text-[12px] text-[#6B7280]">
          Updated {formatDateTime(submission.updatedAt)} ·{" "}
          {submission.readingTimeMinutes} min read
        </div>
      </div>

      {isSelfAuthored && (
        <div
          role="note"
          className="border border-[#FDE68A] bg-[#FFFBEB] px-5 py-4 text-[13px] text-[#92400E]"
        >
          Separation of editorial duties: you authored this submission and cannot
          claim, review, or approve your own work. Another editor must review it.
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
        >
          {actionError}
        </div>
      )}

      {actionSuccess && (
        <div
          role="status"
          className="border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-[13px] text-[#1E40AF]"
        >
          {actionSuccess}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left/Main Column: Submission Content Preview */}
        <div className="lg:col-span-2 space-y-6">
          <article className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
              <span className="text-[#2563EB]">{submission.contentType}</span>
              {submission.categoryName && (
                <span>· {submission.categoryName}</span>
              )}
              {submission.region && <span>· {submission.region}</span>}
              <span>· /{submission.slug}</span>
            </div>

            <h2 className="font-serif text-[30px] sm:text-[34px] font-medium tracking-[-0.02em] text-[#111827] leading-[1.15]">
              {submission.title}
            </h2>

            <p className="text-[16px] leading-relaxed text-[#4B5563]">
              {submission.summary}
            </p>

            <div className="border-y border-[#E5E7EB] py-3.5 flex flex-wrap items-center justify-between gap-4 text-[13px] text-[#6B7280]">
              <div>
                Byline:{" "}
                <strong className="font-medium text-[#111827]">
                  {submission.author?.name ??
                    submission.writerUser?.name ??
                    "Contributor"}
                </strong>
                {submission.author?.roleTitle && (
                  <span> · {submission.author.roleTitle}</span>
                )}
              </div>
              {submission.publishedAt && (
                <span>Published {formatDateTime(submission.publishedAt)}</span>
              )}
            </div>

            {safeCoverUrl && (
              <figure className="border border-[#E5E7EB] bg-[#FAFAF9]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={safeCoverUrl}
                  alt={submission.coverImageAlt || submission.title}
                  className="max-h-[360px] w-full object-cover"
                />
                {submission.coverImageAlt && (
                  <figcaption className="px-4 py-2 text-[12px] text-[#6B7280]">
                    {submission.coverImageAlt}
                  </figcaption>
                )}
              </figure>
            )}

            <div className="pt-2">
              <MarkdownArticle markdown={submission.bodyMarkdown} />
            </div>

            {(submission.topics.length > 0 ||
              submission.tags.length > 0 ||
              submission.sourceName ||
              submission.seoTitle) && (
              <div className="border-t border-[#E5E7EB] pt-5 space-y-3 text-[13px] text-[#4B5563]">
                {submission.topics.length > 0 && (
                  <div>
                    <span className="font-semibold text-[#111827]">Topics: </span>
                    {submission.topics.join(", ")}
                  </div>
                )}
                {submission.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {submission.tags.map((tag) => (
                      <span
                        key={tag.id}
                        className="border border-[#E5E7EB] bg-[#FAFAF9] px-2.5 py-0.5 text-[12px]"
                      >
                        #{tag.name}
                      </span>
                    ))}
                  </div>
                )}
                {submission.sourceName && (
                  <div>
                    <span className="font-semibold text-[#111827]">
                      Source Attribution:{" "}
                    </span>
                    {submission.sourceUrl && isSafeHttpUrl(submission.sourceUrl) ? (
                      <a
                        href={submission.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#2563EB] hover:underline"
                      >
                        {submission.sourceName}
                      </a>
                    ) : (
                      submission.sourceName
                    )}
                  </div>
                )}
                {(submission.seoTitle || submission.seoDescription) && (
                  <div className="border border-[#E5E7EB] bg-[#FAFAF9] p-3.5 text-[12px]">
                    <p className="font-semibold uppercase tracking-[0.08em] text-[#6B7280]">
                      SEO Metadata
                    </p>
                    {submission.seoTitle && (
                      <p className="mt-1 text-[#111827]">
                        Title: {submission.seoTitle}
                      </p>
                    )}
                    {submission.seoDescription && (
                      <p className="mt-0.5 text-[#4B5563]">
                        Description: {submission.seoDescription}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </article>

          {/* Review History Timeline */}
          <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8 space-y-4">
            <div className="flex items-center gap-2 border-b border-[#E5E7EB] pb-3">
              <History className="h-4 w-4 text-[#111827]" aria-hidden="true" />
              <h3 className="font-serif text-[22px] font-medium text-[#111827]">
                Editorial Review History
              </h3>
            </div>

            {submission.reviews.length === 0 ? (
              <p className="text-[14px] text-[#6B7280]">
                No formal review rounds recorded yet for this entry.
              </p>
            ) : (
              <div className="space-y-4">
                {submission.reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="border border-[#E5E7EB] bg-[#FAFAF9] p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827]">
                          Round #{rev.roundNumber}
                        </span>
                        <span className="border border-[#E5E7EB] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-medium uppercase text-[#4B5563]">
                          {formatEditorialStatusLabel(rev.status)}
                        </span>
                      </div>
                      <span className="text-[12px] text-[#6B7280]">
                        Submitted {formatDateTime(rev.submittedAt)}
                      </span>
                    </div>

                    {rev.writerNote && (
                      <p className="text-[13px] text-[#4B5563]">
                        <span className="font-medium text-[#111827]">
                          Writer Note:
                        </span>{" "}
                        {rev.writerNote}
                      </p>
                    )}

                    {rev.feedback && (
                      <div className="border-l-2 border-[#2563EB] bg-[#FFFFFF] px-3.5 py-2.5 text-[13px] text-[#111827]">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#2563EB]">
                          Editorial Feedback
                        </p>
                        <p className="mt-1 whitespace-pre-wrap">
                          {rev.feedback}
                        </p>
                      </div>
                    )}

                    {rev.internalNotes && (
                      <div className="border-l-2 border-[#6B7280] bg-[#FFFFFF] px-3.5 py-2.5 text-[12px] text-[#4B5563]">
                        <p className="font-semibold uppercase tracking-[0.08em] text-[#6B7280]">
                          Internal Notes (Editorial Only)
                        </p>
                        <p className="mt-1 whitespace-pre-wrap">
                          {rev.internalNotes}
                        </p>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#6B7280] pt-1">
                      {rev.reviewerName && (
                        <span>Reviewer: {rev.reviewerName}</span>
                      )}
                      {rev.approvedByName && (
                        <span>Approved by: {rev.approvedByName}</span>
                      )}
                      {rev.publishedByName && (
                        <span>Published by: {rev.publishedByName}</span>
                      )}
                      {rev.reviewedAt && (
                        <span>Reviewed: {formatDateTime(rev.reviewedAt)}</span>
                      )}
                      {rev.publishedAt && (
                        <span>Published: {formatDateTime(rev.publishedAt)}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Editorial Controls */}
        <aside className="space-y-6">
          <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 space-y-5">
            <h3 className="font-serif text-[22px] font-medium text-[#111827] border-b border-[#E5E7EB] pb-3">
              Editorial Actions
            </h3>

            {canBeginOrClaim && (
              <div className="space-y-2">
                <p className="text-[13px] text-[#6B7280]">
                  Claim this submission to move it into active review and lock
                  writer edits while you review it.
                </p>
                <button
                  type="button"
                  disabled={activeAction !== null}
                  onClick={() => {
                    void runAction(
                      "begin_review",
                      "begin_review",
                      () => editorialClient.beginReview(submissionId),
                      "Submission claimed and moved to In Review."
                    );
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 border border-[#111827] bg-[#111827] px-4 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-50 transition-colors"
                >
                  <PlayCircle className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {activeAction === "begin_review"
                      ? "Starting Review..."
                      : "Begin Review"}
                  </span>
                </button>
              </div>
            )}

            {canRelease && (
              <div className="space-y-2 pt-2 border-t border-[#E5E7EB]">
                <button
                  type="button"
                  disabled={activeAction !== null}
                  onClick={() => {
                    void runAction(
                      "release",
                      "release",
                      () => editorialClient.releaseReview(submissionId),
                      "Review assignment released back to Submitted queue."
                    );
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-50 transition-colors"
                >
                  <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {activeAction === "release"
                      ? "Releasing..."
                      : "Release Review Assignment"}
                  </span>
                </button>
              </div>
            )}

            {canMakeDecision && (
              <div className="space-y-4 pt-3 border-t border-[#E5E7EB]">
                <div>
                  <label
                    htmlFor="editorial-feedback"
                    className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                  >
                    Writer-Visible Feedback
                  </label>
                  <textarea
                    id="editorial-feedback"
                    rows={5}
                    maxLength={2000}
                    placeholder="Provide clear, actionable notes on accuracy, structure, or citations (required to request revisions)..."
                    value={feedbackInput}
                    onChange={(event) => {
                      setFeedbackInput(event.target.value);
                      setFeedbackError(null);
                    }}
                    className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="editorial-internal-notes"
                    className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#6B7280]"
                  >
                    Internal Editorial Notes (Hidden from Writer)
                  </label>
                  <textarea
                    id="editorial-internal-notes"
                    rows={3}
                    maxLength={2000}
                    placeholder="Optional internal desk notes for editors..."
                    value={internalNotesInput}
                    onChange={(event) => {
                      setInternalNotesInput(event.target.value);
                      setFeedbackError(null);
                    }}
                    className="mt-2 w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3 py-2 text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none"
                  />
                </div>

                {feedbackError && (
                  <p role="alert" className="text-[12px] text-[#991B1B]">
                    {feedbackError}
                  </p>
                )}

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={activeAction !== null}
                    onClick={handleApprove}
                    className="w-full inline-flex items-center justify-center gap-2 border border-[#065F46] bg-[#065F46] px-4 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-50 transition-opacity"
                  >
                    <CheckCircle className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {activeAction === "approve"
                        ? "Approving..."
                        : "Approve Submission"}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={activeAction !== null}
                    onClick={handleRequestRevisions}
                    className="w-full inline-flex items-center justify-center gap-2 border border-[#92400E] bg-[#FFFBEB] px-4 py-2.5 text-[13px] font-medium text-[#92400E] hover:bg-[#FEF3C7] disabled:opacity-50 transition-colors"
                  >
                    <MessageSquareWarning
                      className="h-4 w-4"
                      aria-hidden="true"
                    />
                    <span>
                      {activeAction === "request_revisions"
                        ? "Sending Revision Request..."
                        : "Request Revisions"}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {submission.status === "in_review" &&
              isAssignedToOtherEditor &&
              !isAdmin && (
                <p className="text-[13px] text-[#6B7280] pt-2 border-t border-[#E5E7EB]">
                  Currently assigned to{" "}
                  <strong className="text-[#111827]">
                    {submission.assignedReviewer?.name}
                  </strong>
                  . Ask them to release the submission before taking over.
                </p>
              )}

            {canPublish && (
              <div className="space-y-3 pt-3 border-t border-[#E5E7EB]">
                <p className="text-[13px] text-[#4B5563]">
                  This submission has passed editorial approval and is ready to
                  publish publicly.
                </p>
                {!confirmPublish ? (
                  <button
                    type="button"
                    disabled={activeAction !== null}
                    onClick={() => setConfirmPublish(true)}
                    className="w-full inline-flex items-center justify-center gap-2 border border-[#111827] bg-[#111827] px-4 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-50 transition-colors"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>Publish Approved Content</span>
                  </button>
                ) : (
                  <div className="border border-[#BFDBFE] bg-[#EFF6FF] p-3.5 space-y-2.5">
                    <p className="text-[12px] text-[#1E40AF] font-medium">
                      Confirm public release? Published content becomes live on
                      Quill public listings immediately.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={activeAction !== null}
                        onClick={() => {
                          void runAction(
                            "publish",
                            "publish",
                            () => editorialClient.publishSubmission(submissionId),
                            "Content published and live in Quill public feeds."
                          );
                        }}
                        className="flex-1 border border-[#111827] bg-[#111827] px-3 py-2 text-[12px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-50"
                      >
                        {activeAction === "publish"
                          ? "Publishing..."
                          : "Confirm Publish"}
                      </button>
                      <button
                        type="button"
                        disabled={activeAction !== null}
                        onClick={() => setConfirmPublish(false)}
                        className="border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-[12px] font-medium text-[#4B5563]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {submission.status === "published" && (
              <div className="space-y-3 pt-3 border-t border-[#E5E7EB]">
                <Link
                  href={`/articles/${submission.slug}`}
                  className="w-full inline-flex items-center justify-center gap-2 border border-[#111827] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#111827] hover:bg-[#111827] hover:text-[#FFFFFF] transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>View Public Article</span>
                </Link>

                {canArchive && !confirmArchive && (
                  <button
                    type="button"
                    disabled={activeAction !== null}
                    onClick={() => setConfirmArchive(true)}
                    className="w-full inline-flex items-center justify-center gap-2 border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#6B7280] hover:border-[#991B1B] hover:text-[#991B1B] transition-colors"
                  >
                    <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Archive Content</span>
                  </button>
                )}

                {canArchive && confirmArchive && (
                  <div className="border border-[#FECACA] bg-[#FEF2F2] p-3.5 space-y-2.5">
                    <p className="text-[12px] text-[#991B1B] font-medium">
                      Archive this article? It will be removed from public
                      listings immediately.
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={activeAction !== null}
                        onClick={() => {
                          void runAction(
                            "archive",
                            "archive",
                            () =>
                              editorialClient.archiveSubmission(submissionId),
                            "Content archived and excluded from public listings."
                          );
                        }}
                        className="flex-1 border border-[#991B1B] bg-[#991B1B] px-3 py-2 text-[12px] font-medium text-[#FFFFFF] disabled:opacity-50"
                      >
                        {activeAction === "archive"
                          ? "Archiving..."
                          : "Confirm Archive"}
                      </button>
                      <button
                        type="button"
                        disabled={activeAction !== null}
                        onClick={() => setConfirmArchive(false)}
                        className="border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-[12px] font-medium text-[#4B5563]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {submission.status === "revision_requested" && (
              <p className="text-[13px] text-[#6B7280]">
                Waiting for the contributor to revise and resubmit this piece.
              </p>
            )}

            {submission.status === "archived" && (
              <p className="text-[13px] text-[#6B7280]">
                This content entry is archived and excluded from public feeds.
              </p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
