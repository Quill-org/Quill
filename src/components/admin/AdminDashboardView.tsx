"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Eye, RefreshCw, X } from "lucide-react";
import {
  adminClient,
  approveWriteUp,
  denyWriteUp,
  formatReviewActionError,
  toSafeAdminErrorMessage,
} from "@/lib/admin";
import { editorialClient } from "@/lib/editorial";
import { isApiError } from "@/lib/api";
import type { AdminDashboardOverview } from "@/types/admin";
import type { EditorialSubmission } from "@/types/editorial";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { useAuth } from "../AuthProvider";
import { MarkdownArticle } from "../MarkdownArticle";
import { InlineDenyForm } from "./InlineDenyForm";
import { formatAdminDateTime } from "./RoleBadge";

export function AdminDashboardView() {
  const { refreshSession } = useAuth();
  const [overview, setOverview] = useState<AdminDashboardOverview | null>(null);
  const [pendingQueue, setPendingQueue] = useState<EditorialSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [denyingId, setDenyingId] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<EditorialSubmission | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [reviewMessage, setReviewMessage] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const handleRefresh = useCallback(() => {
    setError(null);
    setLoading(true);
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      adminClient.getDashboard(),
      editorialClient
        .listQueue({ status: "all", pageSize: 25 })
        .catch(() => null),
    ])
      .then(([data, queue]) => {
        if (!active) return;
        setOverview(data);
        if (queue) {
          setPendingQueue(
            queue.items.filter(
              (item) =>
                item.status === "submitted" ||
                item.status === "in_review" ||
                item.status === "approved"
            )
          );
        }
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (isApiError(err) && (err.status === 401 || err.status === 403)) {
          void refreshSession({ authoritative: true });
        }
        setError(toSafeAdminErrorMessage(err, "dashboard"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshSession, reloadNonce]);

  async function handleApprove(item: EditorialSubmission, publishNow: boolean) {
    setReviewError(null);
    setReviewMessage(null);
    setBusyId(item.id);
    try {
      const updated = await approveWriteUp(item.id, item.status, {
        publishNow,
      });
      setReviewMessage(
        updated.status === "published"
          ? `Approved and published "${item.title}".`
          : `Approved "${item.title}".`
      );
      if (previewItem?.id === item.id) {
        setPreviewItem(null);
      }
      setReloadNonce((prev) => prev + 1);
    } catch (err) {
      setReviewError(formatReviewActionError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeny(item: EditorialSubmission, feedback: string) {
    setReviewError(null);
    setReviewMessage(null);
    setBusyId(item.id);
    try {
      await denyWriteUp(item.id, item.status, feedback);
      setDenyingId(null);
      if (previewItem?.id === item.id) {
        setPreviewItem(null);
      }
      setReviewMessage(
        `Denied "${item.title}" and sent feedback to the contributor.`
      );
      setReloadNonce((prev) => prev + 1);
    } catch (err) {
      setReviewError(formatReviewActionError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleTogglePreview(item: EditorialSubmission) {
    if (previewItem?.id === item.id) {
      setPreviewItem(null);
      return;
    }
    setLoadingPreviewId(item.id);
    setReviewError(null);
    try {
      const full = await editorialClient.getSubmission(item.id);
      setPreviewItem(full);
    } catch (err) {
      setReviewError(formatReviewActionError(err, "Unable to load write-up preview."));
    } finally {
      setLoadingPreviewId(null);
    }
  }

  if (loading && !overview) {
    return <LoadingState message="Loading console metrics..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Unable to load dashboard"
        message={error}
        onRetry={handleRefresh}
      />
    );
  }

  if (!overview) {
    return null;
  }

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between gap-4">
        <p className="text-[13px] text-[#6B7280]">
          Live directory, write-up approvals, editorial pipeline, and audit summary.
        </p>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading}
          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-[12px] font-medium text-[#111827] hover:border-[#111827] transition-colors disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {/* Direct Write-up Approval Queue */}
      <section
        aria-label="Write-ups needing review"
        className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
          <div>
            <h2 className="font-serif text-[20px] font-medium text-[#111827]">
              Write-ups awaiting decision ({pendingQueue.length})
            </h2>
            <p className="mt-0.5 text-[13px] text-[#6B7280]">
              Preview, approve, publish, or deny submitted contributor drafts right here.
            </p>
          </div>
          <Link
            href="/admin/content"
            className="text-[13px] font-medium text-[#2563EB] hover:underline"
          >
            All content ({overview.content.total})
          </Link>
        </div>

        {reviewMessage && (
          <div
            role="status"
            className="rounded-[8px] border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-[13px] text-[#065F46]"
          >
            {reviewMessage}
          </div>
        )}
        {reviewError && (
          <div
            role="alert"
            className="rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
          >
            {reviewError}
          </div>
        )}

        {pendingQueue.length === 0 ? (
          <div className="rounded-[8px] bg-[#FAFAF9] border border-[#E5E7EB] px-4 py-3.5 text-[13px] text-[#6B7280]">
            All caught up — no pending write-ups waiting for approval right now.
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {pendingQueue.map((item) => {
              const isBusy = busyId === item.id;
              const isPreviewOpen = previewItem?.id === item.id;

              return (
                <div key={item.id} className="py-4 first:pt-1 last:pb-1">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-[4px] border border-[#E5E7EB] bg-[#FAFAF9] px-2 py-0.5 text-[11px] font-medium capitalize text-[#374151]">
                          {item.contentType}
                        </span>
                        <span className="rounded-[4px] border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-medium capitalize text-[#1E40AF]">
                          {item.status.replace(/_/g, " ")}
                        </span>
                        <span className="text-[12px] text-[#6B7280]">
                          {item.author?.name ?? item.writerUser?.name ?? "Contributor"}
                        </span>
                      </div>
                      <h3 className="mt-1.5 font-serif text-[18px] font-medium text-[#111827] leading-snug">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-[13px] text-[#6B7280] line-clamp-2">
                        {item.summary}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={loadingPreviewId === item.id}
                        onClick={() => void handleTogglePreview(item)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-[12px] font-medium text-[#111827] hover:border-[#111827] transition-colors cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {loadingPreviewId === item.id
                            ? "Loading..."
                            : isPreviewOpen
                              ? "Hide preview"
                              : "Preview"}
                        </span>
                      </button>

                      {item.status !== "approved" && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleApprove(item, false)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3 text-[12px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <span>Approve</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApprove(item, true)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#111827] bg-[#111827] px-3 text-[12px] font-medium text-[#FFFFFF] hover:bg-[#16A34A] hover:border-[#16A34A] disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {item.status === "approved"
                            ? "Publish live"
                            : "Approve & publish"}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setDenyingId((prev) =>
                            prev === item.id ? null : item.id
                          )
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#FECACA] bg-[#FFFFFF] px-3 text-[12px] font-medium text-[#991B1B] hover:border-[#991B1B] disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Deny</span>
                      </button>
                    </div>
                  </div>

                  {denyingId === item.id && (
                    <InlineDenyForm
                      title={item.title}
                      busy={isBusy}
                      onCancel={() => setDenyingId(null)}
                      onConfirmDeny={(feedback) => handleDeny(item, feedback)}
                    />
                  )}

                  {isPreviewOpen && previewItem && (
                    <div className="mt-4 rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] p-5 space-y-3">
                      <p className="text-[12px] font-medium text-[#6B7280]">
                        Article preview
                      </p>
                      <MarkdownArticle markdown={previewItem.bodyMarkdown} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* User Metrics */}
      <section aria-label="User metrics">
        <h2 className="text-[13px] font-medium text-[#6B7280]">
          Accounts &amp; roles
        </h2>
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: "Total users", value: overview.users.total },
            { label: "Verified", value: overview.users.verifiedCount },
            { label: "Suspended", value: overview.users.suspendedCount },
            { label: "Governance", value: overview.users.byRole.admin },
            { label: "Editors", value: overview.users.byRole.editor },
            {
              label: "Writers / Readers",
              value: `${overview.users.byRole.writer} / ${overview.users.byRole.reader}`,
            },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-4"
            >
              <p className="text-[12px] text-[#6B7280]">{card.label}</p>
              <p className="mt-1.5 font-serif text-[24px] font-medium text-[#111827] tabular-nums">
                {card.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Content Workflow Metrics */}
      <section aria-label="Content metrics">
        <h2 className="text-[13px] font-medium text-[#6B7280]">
          Editorial &amp; content inventory
        </h2>
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            { label: "Total items", value: overview.content.total },
            { label: "Published", value: overview.content.publishedCount },
            { label: "Drafts", value: overview.content.draftCount },
            { label: "Submitted", value: overview.content.submittedCount },
            { label: "In review", value: overview.content.inReviewCount },
            {
              label: "Revisions / Approved",
              value: `${overview.content.revisionRequestedCount} / ${overview.content.approvedCount}`,
            },
            { label: "Archived", value: overview.content.archivedCount },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-4"
            >
              <p className="text-[12px] text-[#6B7280]">{card.label}</p>
              <p className="mt-1.5 font-serif text-[24px] font-medium text-[#111827] tabular-nums">
                {card.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Quick Actions */}
      <section
        aria-label="Operational areas"
        className="grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        {[
          {
            title: "User & Role Governance",
            description:
              "Search accounts, assign roles with audited justification, and suspend or reactivate access.",
            href: "/admin/users",
            cta: "Manage users",
          },
          {
            title: "Content Operations",
            description:
              "Review, approve, deny, publish, or update metadata across all articles and drafts.",
            href: "/admin/content",
            cta: "Browse content",
          },
          {
            title: "Site Settings & Staff",
            description:
              "Update publication headline, announcement banner, and contact email across public routes.",
            href: "/admin/settings",
            cta: "Open settings",
          },
        ].map((area) => (
          <Link
            key={area.href}
            href={area.href}
            className="group rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-5 hover:border-[#111827] transition-colors flex flex-col justify-between"
          >
            <div>
              <h3 className="font-serif text-[20px] font-medium text-[#111827]">
                {area.title}
              </h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B7280]">
                {area.description}
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#2563EB] group-hover:underline">
              {area.cta}
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </Link>
        ))}
      </section>

      {/* Recent Audit Activity */}
      <section
        aria-label="Recent operational activity"
        className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF]"
      >
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
          <h2 className="font-serif text-[20px] font-medium text-[#111827]">
            Recent audit events
          </h2>
          <Link
            href="/admin/audit-log"
            className="text-[13px] font-medium text-[#2563EB] hover:underline"
          >
            View full log
          </Link>
        </div>

        {overview.recentAudit.length === 0 ? (
          <div className="p-6 text-[13px] text-[#6B7280]">
            No audit events recorded yet.
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {overview.recentAudit.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-3.5 text-[13px]"
              >
                <div>
                  <span className="font-mono text-[12px] font-semibold text-[#111827]">
                    {entry.action}
                  </span>
                  <span className="ml-2 text-[#4B5563]">
                    {entry.entityType} ({entry.entityId})
                  </span>
                  {entry.actor && (
                    <span className="ml-2 text-[#6B7280]">
                      by {entry.actor.name}
                    </span>
                  )}
                </div>
                <span className="text-[12px] text-[#6B7280]">
                  {formatAdminDateTime(entry.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
