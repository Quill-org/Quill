"use client";

import { FormEvent, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  authClient,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  toSafeAuthErrorMessage,
  validatePasswordResetInput,
  type PasswordResetFieldErrors,
} from "@/lib/auth";
import type { PasswordResetConfirmResult } from "@/types/auth";

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token =
    searchParams.get("token")?.trim() ||
    searchParams.get("token_hash")?.trim() ||
    "";
  const urlError = searchParams.get("error")?.trim() ?? "";

  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<PasswordResetFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<PasswordResetConfirmResult | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);

  const hasInvalidLink = Boolean(urlError) || !token;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current || !token) return;

    setSubmitError(null);
    setResult(null);

    const validation = validatePasswordResetInput({
      token,
      newPassword,
      confirmNewPassword,
    });
    if (!validation.valid || !validation.data) {
      setFieldErrors(validation.fieldErrors);
      setSubmitError(validation.message || "Check your new password.");
      return;
    }

    setFieldErrors({});
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const resetResult = await authClient.resetPassword({
        token: validation.data.token,
        newPassword: validation.data.newPassword,
        confirmNewPassword,
      });
      setResult(resetResult);
      setNewPassword("");
      setConfirmNewPassword("");
    } catch (err) {
      setSubmitError(toSafeAuthErrorMessage(err, "reset"));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="reset-password-heading"
      className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        Password Recovery
      </p>
      <h1
        id="reset-password-heading"
        className="mt-2 font-serif text-[32px] font-medium tracking-[-0.02em] text-[#111827]"
      >
        Choose a new password
      </h1>

      {hasInvalidLink && !result ? (
        <div className="mt-6 space-y-5">
          <div
            role="alert"
            className="border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-[13px] text-[#991B1B]"
          >
            This password reset link is missing, invalid, or has expired.
            Request a fresh reset link to continue.
          </div>
          <Link
            href="/forgot-password"
            className="inline-flex items-center border border-[#111827] bg-[#111827] px-5 py-2.5 text-[14px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
          >
            Request new reset link
          </Link>
        </div>
      ) : result ? (
        <div
          role="status"
          className="mt-6 border border-[#2563EB]/30 bg-[#FAFAF9] p-5 text-[14px] text-[#111827]"
        >
          <p className="font-medium">Password Updated</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B7280]">
            {result.message}
          </p>
          <Link
            href="/login"
            className="mt-4 inline-flex items-center border border-[#111827] bg-[#111827] px-5 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
          >
            Sign in with new password
          </Link>
        </div>
      ) : (
        <>
          <p className="mt-2 text-[14px] leading-relaxed text-[#6B7280]">
            Enter a strong password ({MIN_PASSWORD_LENGTH}&ndash;
            {MAX_PASSWORD_LENGTH} characters). Resetting your password revokes
            any previously active sessions.
          </p>

          {submitError && (
            <div
              role="alert"
              className="mt-6 border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-[13px] text-[#991B1B]"
            >
              {submitError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
            <div>
              <label
                htmlFor="reset-new-password"
                className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
              >
                New Password
              </label>
              <input
                id="reset-new-password"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                required
                minLength={MIN_PASSWORD_LENGTH}
                maxLength={MAX_PASSWORD_LENGTH}
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  if (fieldErrors.newPassword) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      newPassword: undefined,
                    }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.newPassword)}
                placeholder={`${MIN_PASSWORD_LENGTH}+ characters`}
                className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
              />
              {fieldErrors.newPassword && (
                <p className="mt-1.5 text-[12px] text-[#991B1B]">
                  {fieldErrors.newPassword}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="reset-confirm-password"
                className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
              >
                Confirm New Password
              </label>
              <input
                id="reset-confirm-password"
                name="confirmNewPassword"
                type="password"
                autoComplete="new-password"
                required
                value={confirmNewPassword}
                onChange={(event) => {
                  setConfirmNewPassword(event.target.value);
                  if (fieldErrors.confirmNewPassword) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      confirmNewPassword: undefined,
                    }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.confirmNewPassword)}
                placeholder="Re-enter new password"
                className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
              />
              {fieldErrors.confirmNewPassword && (
                <p className="mt-1.5 text-[12px] text-[#991B1B]">
                  {fieldErrors.confirmNewPassword}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center border border-[#111827] bg-[#111827] px-6 py-2.5 text-[14px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-60 transition-colors"
            >
              {isSubmitting ? "Updating password..." : "Reset password"}
            </button>
          </form>
        </>
      )}
    </section>
  );
}
