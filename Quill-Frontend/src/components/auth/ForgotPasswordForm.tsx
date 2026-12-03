"use client";

import { FormEvent, useRef, useState } from "react";
import Link from "next/link";
import {
  authClient,
  isValidAuthEmail,
  toSafeAuthErrorMessage,
} from "@/lib/auth";
import type { PasswordResetRequestResult } from "@/types/auth";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<PasswordResetRequestResult | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;

    setSubmitError(null);
    setResult(null);

    const trimmed = email.trim().toLowerCase();
    if (!isValidAuthEmail(trimmed)) {
      setFieldError("Enter a valid email address.");
      return;
    }

    setFieldError(null);
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const redirectTo =
        typeof window !== "undefined"
          ? `${window.location.origin}/reset-password`
          : undefined;
      const response = await authClient.requestPasswordReset({
        email: trimmed,
        redirectTo,
      });
      setResult(response);
      setEmail("");
    } catch (err) {
      setSubmitError(toSafeAuthErrorMessage(err, "reset"));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="forgot-password-heading"
      className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        Password Recovery
      </p>
      <h1
        id="forgot-password-heading"
        className="mt-2 font-serif text-[32px] font-medium tracking-[-0.02em] text-[#111827]"
      >
        Reset your password
      </h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[#6B7280]">
        Enter your account email address to request a password reset link.
      </p>

      {result && (
        <div
          role="status"
          className="mt-6 border border-[#2563EB]/30 bg-[#FAFAF9] p-4 text-[14px] text-[#111827]"
        >
          <p className="font-medium">
            {result.isMockPreview
              ? "Preview Reset Request Recorded"
              : result.emailDeliveryConfigured
                ? "Check Your Inbox"
                : "Password Reset Requested"}
          </p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B7280]">
            {result.message}
          </p>
          {!result.emailDeliveryConfigured && !result.isMockPreview && (
            <p className="mt-2 text-[12px] leading-relaxed text-[#6B7280]">
              Note: Transactional password reset emails require the backend
              email provider to be configured.
            </p>
          )}
        </div>
      )}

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
            htmlFor="forgot-email"
            className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
          >
            Email Address
          </label>
          <input
            id="forgot-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (fieldError) setFieldError(null);
            }}
            aria-invalid={Boolean(fieldError)}
            placeholder="reader@example.com"
            className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
          />
          {fieldError && (
            <p className="mt-1.5 text-[12px] text-[#991B1B]">{fieldError}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex items-center justify-center border border-[#111827] bg-[#111827] px-6 py-2.5 text-[14px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-60 transition-colors"
        >
          {isSubmitting ? "Submitting..." : "Request password reset"}
        </button>
      </form>

      <div className="mt-8 border-t border-[#E5E7EB] pt-5 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#6B7280]">
        <Link
          href="/login"
          className="font-medium text-[#111827] underline underline-offset-4 hover:text-[#2563EB]"
        >
          Back to sign in
        </Link>
        <Link
          href="/verify-email"
          className="hover:text-[#111827] transition-colors"
        >
          Verify email address
        </Link>
      </div>
    </section>
  );
}
