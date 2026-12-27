"use client";

import { useCallback, useEffect, useState } from "react";
import { adminClient, toSafeAdminErrorMessage } from "@/lib/admin";
import { isApiError } from "@/lib/api";
import type { AdminStaffSummary } from "@/types/admin";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { useAuth } from "../AuthProvider";
import { RoleBadge, formatAdminDateTime } from "./RoleBadge";

export function AdminSettingsView() {
  const { refreshSession } = useAuth();

  const [staffUsers, setStaffUsers] = useState<AdminStaffSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const handleRetry = useCallback(() => {
    setLoadError(null);
    setLoading(true);
    setReloadNonce((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let active = true;
    adminClient
      .getSettings()
      .then((res) => {
        if (!active) return;
        setStaffUsers(res.staffUsers);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (isApiError(err) && (err.status === 401 || err.status === 403)) {
          void refreshSession({ authoritative: true });
        }
        setLoadError(toSafeAdminErrorMessage(err, "settings_load"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshSession, reloadNonce]);

  if (loading && staffUsers.length === 0) {
    return <LoadingState message="Loading staff roster..." />;
  }

  if (loadError) {
    return (
      <ErrorState
        title="Unable to load staff roster"
        message={loadError}
        onRetry={handleRetry}
      />
    );
  }

  return (
    <div className="max-w-3xl">
      <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 space-y-4">
        <div>
          <h2 className="font-serif text-[22px] font-medium text-[#111827]">
            Admin &amp; Editor Roster
          </h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Active governance and editorial leadership accounts. Use User Governance to update roles.
          </p>
        </div>

        <div className="divide-y divide-[#E5E7EB]">
          {staffUsers.length === 0 ? (
            <p className="text-[13px] text-[#6B7280]">No staff accounts found.</p>
          ) : (
            staffUsers.map((staff) => (
              <div key={staff.id} className="py-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-medium text-[#111827]">
                    {staff.name}
                  </p>
                  <RoleBadge role={staff.role} />
                </div>
                <p className="text-[12px] text-[#6B7280]">{staff.email}</p>
                <p className="text-[11px] text-[#9CA3AF]">
                  Added {formatAdminDateTime(staff.createdAt)}
                </p>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
