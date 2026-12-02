"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  deriveDraftSlug,
  toSafeWriterErrorMessage,
  validateWriterProfileInput,
  writerClient,
  type WriterProfileFieldErrors,
} from "@/lib/writer";
import { isApiError } from "@/lib/api";
import type { WriterProfile } from "@/types/writer";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { useAuth } from "../AuthProvider";
import { WriterNav } from "./WriterNav";

export function WriterProfileEditor() {
  const { refreshSession } = useAuth();
  const [profile, setProfile] = useState<WriterProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [roleTitle, setRoleTitle] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");

  const [fieldErrors, setFieldErrors] = useState<WriterProfileFieldErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const savingRef = useRef(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await writerClient.getProfile();
      setProfile(data);
      setName(data.name);
      setSlug(data.slug);
      setRoleTitle(data.roleTitle ?? "");
      setBio(data.bio ?? "");
      setAvatarUrl(data.avatarUrl ?? "");
    } catch (error) {
      if (isApiError(error) && (error.status === 401 || error.status === 403)) {
        void refreshSession({ authoritative: true });
      }
      setLoadError(toSafeWriterErrorMessage(error, "profile"));
    } finally {
      setLoading(false);
    }
  }, [refreshSession]);

  useEffect(() => {
    let active = true;
    writerClient
      .getProfile()
      .then((data) => {
        if (!active) return;
        setProfile(data);
        setName(data.name);
        setSlug(data.slug);
        setRoleTitle(data.roleTitle ?? "");
        setBio(data.bio ?? "");
        setAvatarUrl(data.avatarUrl ?? "");
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (isApiError(error) && (error.status === 401 || error.status === 403)) {
          void refreshSession({ authoritative: true });
        }
        setLoadError(toSafeWriterErrorMessage(error, "profile"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshSession]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;

    setSaveError(null);
    setSaveStatus(null);
    setFieldErrors({});

    const validation = validateWriterProfileInput({
      name,
      slug,
      roleTitle,
      bio,
      avatarUrl,
    });

    if (!validation.valid || !validation.data) {
      setFieldErrors(validation.fieldErrors);
      setSaveError(
        validation.message || "Please review the writer profile fields."
      );
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    try {
      const updated = await writerClient.updateProfile(validation.data);
      setProfile(updated);
      setName(updated.name);
      setSlug(updated.slug);
      setRoleTitle(updated.roleTitle ?? "");
      setBio(updated.bio ?? "");
      setAvatarUrl(updated.avatarUrl ?? "");
      setSaveStatus(
        updated.isMockPreview
          ? "Preview mode: writer byline updated in memory."
          : "Writer profile updated successfully."
      );
    } catch (error) {
      if (isApiError(error) && (error.status === 401 || error.status === 403)) {
        void refreshSession({ authoritative: true });
      }
      setSaveError(toSafeWriterErrorMessage(error, "profile"));
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }

  return (
    <div>
      <WriterNav />

      {loading ? (
        <LoadingState message="Loading your writer profile..." />
      ) : loadError ? (
        <ErrorState
          title="Unable to load writer profile"
          message={loadError}
          onRetry={() => {
            void loadProfile();
          }}
        />
      ) : (
        <div className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8">
          <div className="border-b border-[#E5E7EB] pb-5 mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-[24px] font-medium text-[#111827]">
                Byline & Contributor Profile
              </h2>
              <p className="mt-1 text-[14px] text-[#6B7280]">
                This author record is attached automatically when you create new
                drafts.
              </p>
            </div>
            {profile && (
              <span className="border border-[#E5E7EB] bg-[#FAFAF9] px-3 py-1 text-[12px] text-[#6B7280]">
                Slug: {profile.slug}
              </span>
            )}
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor="writer-name"
                  className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                >
                  Byline Name
                </label>
                <input
                  id="writer-name"
                  name="name"
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setSaveStatus(null);
                  }}
                  aria-invalid={Boolean(fieldErrors.name)}
                  className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
                />
                {fieldErrors.name && (
                  <p className="mt-1.5 text-[12px] text-[#991B1B]">
                    {fieldErrors.name}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="writer-slug"
                    className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                  >
                    Author Slug
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const nextSlug = deriveDraftSlug(name);
                      if (nextSlug) setSlug(nextSlug);
                    }}
                    className="text-[12px] text-[#2563EB] hover:underline"
                  >
                    Generate from name
                  </button>
                </div>
                <input
                  id="writer-slug"
                  name="slug"
                  type="text"
                  required
                  maxLength={120}
                  value={slug}
                  onChange={(event) => {
                    setSlug(event.target.value.toLowerCase());
                    setSaveStatus(null);
                  }}
                  aria-invalid={Boolean(fieldErrors.slug)}
                  className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
                />
                {fieldErrors.slug && (
                  <p className="mt-1.5 text-[12px] text-[#991B1B]">
                    {fieldErrors.slug}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label
                  htmlFor="writer-role-title"
                  className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                >
                  Editorial Role Title (Optional)
                </label>
                <input
                  id="writer-role-title"
                  name="roleTitle"
                  type="text"
                  maxLength={120}
                  placeholder="e.g. Science & Policy Correspondent"
                  value={roleTitle}
                  onChange={(event) => {
                    setRoleTitle(event.target.value);
                    setSaveStatus(null);
                  }}
                  aria-invalid={Boolean(fieldErrors.roleTitle)}
                  className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
                />
                {fieldErrors.roleTitle && (
                  <p className="mt-1.5 text-[12px] text-[#991B1B]">
                    {fieldErrors.roleTitle}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="writer-avatar-url"
                  className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                >
                  Avatar Image URL (Optional)
                </label>
                <input
                  id="writer-avatar-url"
                  name="avatarUrl"
                  type="url"
                  maxLength={2048}
                  placeholder="https://..."
                  value={avatarUrl}
                  onChange={(event) => {
                    setAvatarUrl(event.target.value);
                    setSaveStatus(null);
                  }}
                  aria-invalid={Boolean(fieldErrors.avatarUrl)}
                  className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
                />
                {fieldErrors.avatarUrl && (
                  <p className="mt-1.5 text-[12px] text-[#991B1B]">
                    {fieldErrors.avatarUrl}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="writer-bio"
                className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
              >
                Contributor Biography
              </label>
              <textarea
                id="writer-bio"
                name="bio"
                rows={4}
                maxLength={1000}
                placeholder="Brief background shown alongside your attributed writing."
                value={bio}
                onChange={(event) => {
                  setBio(event.target.value);
                  setSaveStatus(null);
                }}
                aria-invalid={Boolean(fieldErrors.bio)}
                className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
              />
              <div className="mt-1 flex items-center justify-between text-[12px] text-[#6B7280]">
                <span>{fieldErrors.bio ?? "Up to 1,000 characters."}</span>
                <span>{bio.length}/1000</span>
              </div>
            </div>

            {saveError && (
              <div
                role="alert"
                className="border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
              >
                {saveError}
              </div>
            )}

            {saveStatus && (
              <div
                role="status"
                className="border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-3 text-[13px] text-[#1E40AF]"
              >
                {saveStatus}
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center border border-[#111827] bg-[#111827] px-5 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-50 transition-colors"
              >
                {isSaving ? "Saving profile..." : "Save Writer Profile"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
