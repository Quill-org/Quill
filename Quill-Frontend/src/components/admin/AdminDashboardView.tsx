"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, RefreshCw } from "lucide-react";
import { adminClient, toSafeAdminErrorMessage } from "@/lib/admin";
import { isApiError } from "@/lib/api";
import type { AdminDashboardOverview } from "@/types/admin";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { useAuth } from "../AuthProvider";
import { formatAdminDateTime } from "./RoleBadge";

export function AdminDashboardView() {
  const { refreshSession } = useAuth();
  const [overview, setOverview] = useState<AdminDashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const handleRefresh = useCallback(() => {
    setError(null);
    setLoading(true);
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;
    adminClient
      .getDashboard()
      .then((data) => {
        if (!active) return;
        setOverview(data);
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

  if (loading && !overview) {
    return <LoadingState message="Loading administration metrics..." />;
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
          Live directory, editorial pipeline, and administrative audit summary.
        </p>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#111827] hover:border-[#111827] transition-colors disabled:opacity-60"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Refresh
        </button>
      </div>

      {/* User Metrics */}
      <section aria-label="User metrics">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
          Accounts &amp; Roles
        </h2>
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: "Total Users", value: overview.users.total },
            { label: "Verified", value: overview.users.verifiedCount },
            { label: "Suspended", value: overview.users.suspendedCount },
            { label: "Admins", value: overview.users.byRole.admin },
            { label: "Editors", value: overview.users.byRole.editor },
            {
              label: "Writers / Readers",
              value: `${overview.users.byRole.writer} / ${overview.users.byRole.reader}`,
            },
          ].map((card) => (
            <div
              key={card.label}
              className="border border-[#E5E7EB] bg-[#FFFFFF] p-4"
            >
              <p className="text-[11px] uppercase tracking-[0.08em] text-[#6B7280]">
                {card.label}
              </p>
              <p className="mt-1.5 font-serif text-[24px] font-medium text-[#111827]">
                {card.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Content Workflow Metrics */}
      <section aria-label="Content metrics">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
          Editorial &amp; Content Inventory
        </h2>
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            { label: "Total Items", value: overview.content.total },
            { label: "Published", value: overview.content.publishedCount },
            { label: "Drafts", value: overview.content.draftCount },
            { label: "Submitted", value: overview.content.submittedCount },
            { label: "In Review", value: overview.content.inReviewCount },
            {
              label: "Revisions / Approved",
              value: `${overview.content.revisionRequestedCount} / ${overview.content.approvedCount}`,
            },
            { label: "Archived", value: overview.content.archivedCount },
          ].map((card) => (
            <div
              key={card.label}
              className="border border-[#E5E7EB] bg-[#FFFFFF] p-4"
            >
              <p className="text-[11px] uppercase tracking-[0.08em] text-[#6B7280]">
                {card.label}
              </p>
              <p className="mt-1.5 font-serif text-[24px] font-medium text-[#111827]">
                {card.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Quick Actions */}
      <section aria-label="Administrative areas" className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            title: "User & Role Governance",
            description:
              "Search accounts, assign roles with audited justification, and suspend or reactivate access.",
            href: "/admin/users",
            cta: "Manage Users",
          },
          {
            title: "Content Operations",
            description:
              "Inspect content across all workflow statuses and update safe metadata without bypassing editorial review.",
            href: "/admin/content",
            cta: "Browse Content",
          },
          {
            title: "Site Settings & Staff",
            description:
              "Update publication headline, announcement banner, and contact email across public routes.",
            href: "/admin/settings",
            cta: "Open Settings",
          },
        ].map((area) => (
          <Link
            key={area.href}
            href={area.href}
            className="group border border-[#E5E7EB] bg-[#FFFFFF] p-5 hover:border-[#111827] transition-colors flex flex-col justify-between"
          >
            <div>
              <h3 className="font-serif text-[20px] font-medium text-[#111827]">
                {area.title}
              </h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B7280]">
                {area.description}
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#2563EB] group-hover:underline">
              {area.cta}
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </Link>
        ))}
      </section>

      {/* Recent Audit Activity */}
      <section aria-label="Recent administrative activity" className="border border-[#E5E7EB] bg-[#FFFFFF]">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
          <h2 className="font-serif text-[20px] font-medium text-[#111827]">
            Recent Audit Events
          </h2>
          <Link
            href="/admin/audit-log"
            className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#2563EB] hover:underline"
          >
            View Full Audit Log
          </Link>
        </div>

        {overview.recentAudit.length === 0 ? (
          <div className="p-6 text-[13px] text-[#6B7280]">
            No administrative audit events recorded yet.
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
                  <span className="mx-2 text-[#9CA3AF]">•</span>
                  <span className="text-[#4B5563]">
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
