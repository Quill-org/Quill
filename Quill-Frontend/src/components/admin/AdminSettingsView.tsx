"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import {
  adminClient,
  toSafeAdminErrorMessage,
  validateAdminSettingsInput,
} from "@/lib/admin";
import { isApiError } from "@/lib/api";
import type { AdminSiteSettings, AdminStaffSummary } from "@/types/admin";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { useAuth } from "../AuthProvider";
import { RoleBadge, formatAdminDateTime } from "./RoleBadge";

const EMPTY_SETTINGS: AdminSiteSettings = {
  siteName: "",
  tagline: "",
  heroHeadline: "",
  heroSubheadline: "",
  announcementText: "",
  announcementHref: "",
  contactEmail: "",
};

export function AdminSettingsView() {
  const { refreshSession } = useAuth();

  const [formState, setFormState] = useState<AdminSiteSettings>(EMPTY_SETTINGS);
  const [staffUsers, setStaffUsers] = useState<AdminStaffSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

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
        setFormState(res.settings);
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

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    setSaveSuccess(null);

    const validation = validateAdminSettingsInput(formState);
    if (!validation.valid || !validation.data) {
      setSaveError(validation.message || "Invalid site settings input.");
      return;
    }

    setSaving(true);
    try {
      const updated = await adminClient.updateSettings(validation.data);
      setFormState(updated);
      setSaveSuccess("Site settings saved and public caches revalidated.");
    } catch (err) {
      setSaveError(toSafeAdminErrorMessage(err, "settings_update"));
    } finally {
      setSaving(false);
    }
  }

  if (loading && !formState.siteName) {
    return <LoadingState message="Loading site settings..." />;
  }

  if (loadError) {
    return (
      <ErrorState
        title="Unable to load site settings"
        message={loadError}
        onRetry={handleRetry}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Settings Form */}
      <section className="lg:col-span-2 border border-[#E5E7EB] bg-[#FFFFFF] p-6 space-y-5">
        <div>
          <h2 className="font-serif text-[22px] font-medium text-[#111827]">
            Publication Configuration
          </h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Controls shared publication branding, homepage hero copy, announcement bar, and editorial contact email.
          </p>
        </div>

        {saveError && (
          <div
            role="alert"
            className="border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
          >
            {saveError}
          </div>
        )}

        {saveSuccess && (
          <div
            role="status"
            className="border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-[13px] text-[#065F46]"
          >
            {saveSuccess}
          </div>
        )}

        <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block text-[12px] font-medium text-[#374151]">
              Site Name
              <input
                type="text"
                required
                value={formState.siteName}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, siteName: e.target.value }))
                }
                className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
              />
            </label>
            <label className="block text-[12px] font-medium text-[#374151]">
              Contact Email
              <input
                type="email"
                required
                value={formState.contactEmail}
                onChange={(e) =>
                  setFormState((s) => ({ ...s, contactEmail: e.target.value }))
                }
                className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
              />
            </label>
          </div>

          <label className="block text-[12px] font-medium text-[#374151]">
            Tagline
            <input
              type="text"
              required
              value={formState.tagline}
              onChange={(e) =>
                setFormState((s) => ({ ...s, tagline: e.target.value }))
              }
              className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
            />
          </label>

          <label className="block text-[12px] font-medium text-[#374151]">
            Hero Headline
            <input
              type="text"
              required
              value={formState.heroHeadline}
              onChange={(e) =>
                setFormState((s) => ({ ...s, heroHeadline: e.target.value }))
              }
              className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
            />
          </label>

          <label className="block text-[12px] font-medium text-[#374151]">
            Hero Subheadline
            <textarea
              rows={3}
              required
              value={formState.heroSubheadline}
              onChange={(e) =>
                setFormState((s) => ({ ...s, heroSubheadline: e.target.value }))
              }
              className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block text-[12px] font-medium text-[#374151]">
              Announcement Text (optional)
              <input
                type="text"
                value={formState.announcementText}
                onChange={(e) =>
                  setFormState((s) => ({
                    ...s,
                    announcementText: e.target.value,
                  }))
                }
                className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
              />
            </label>
            <label className="block text-[12px] font-medium text-[#374151]">
              Announcement Link (optional)
              <input
                type="text"
                value={formState.announcementHref}
                onChange={(e) =>
                  setFormState((s) => ({
                    ...s,
                    announcementHref: e.target.value,
                  }))
                }
                placeholder="/discover"
                className="mt-1 block w-full border border-[#E5E7EB] px-3 py-2 text-[13px] text-[#111827]"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="border border-[#111827] bg-[#111827] px-5 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors disabled:opacity-50"
          >
            {saving ? "Saving Settings..." : "Save Site Settings"}
          </button>
        </form>
      </section>

      {/* Staff Directory Roster */}
      <aside className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 space-y-4 self-start">
        <div>
          <h3 className="font-serif text-[20px] font-medium text-[#111827]">
            Admin &amp; Editor Roster
          </h3>
          <p className="mt-1 text-[12px] text-[#6B7280]">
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
      </aside>
    </div>
  );
}
