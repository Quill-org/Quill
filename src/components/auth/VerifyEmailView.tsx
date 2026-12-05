"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  authClient,
  isValidAuthEmail,
  toSafeAuthErrorMessage,
} from "@/lib/auth";
import type {
  EmailVerificationConfirmResult,
  EmailVerificationRequestResult,
} from "@/types/auth";
import { useAuth } from "../AuthProvider";

export function VerifyEmailView() {
  const searchParams = useSearchParams();
  const { refreshSession } = useAuth();

  const token =
    searchParams.get("token")?.trim() ||
    searchParams.get("token_hash")?.trim() ||
    "";
  const alreadyVerified = searchParams.get("verified") === "1";
  const urlError = searchParams.get("error")?.trim() ?? "";
  const prefilledEmail = searchParams.get("email")?.trim() ?? "";

  const [email, setEmail] = useState(prefilledEmail);
  const [isVerifyingToken, setIsVerifyingToken] = useState(
    Boolean(token) && !alreadyVerified
  );
  const [tokenResult, setTokenResult] =
    useState<EmailVerificationConfirmResult | null>(
      alreadyVerified && !urlError
        ? {
            verified: true,
            user: null,
            message:
              "Your email address is verified. You can sign in to your account now.",
          }
        : null
    );
  const [tokenError, setTokenError] = useState<string | null>(
    urlError
      ? "This verification link is invalid or has expired. Request a new verification email below."
      : null
  );

  const [fieldError, setFieldError] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [resendResult, setResendResult] =
    useState<EmailVerificationRequestResult | null>(null);
  const [isResending, setIsResending] = useState(false);

  const verifiedTokenRef = useRef<string | null>(null);
  const resendingRef = useRef(false);

  useEffect(() => {
    if (alreadyVerified && !token && !urlError) {
      void refreshSession({ authoritative: true });
      return;
    }

    if (!token || verifiedTokenRef.current === token) {
      return;
    }

    verifiedTokenRef.current = token;
    let cancelled = false;

    async function runVerification() {
      setIsVerifyingToken(true);
      setTokenError(null);
      try {
        const verified = await authClient.verifyEmail(token);
        if (cancelled) return;
        setTokenResult(verified);
        await refreshSession({ authoritative: true });
      } catch (err) {
        if (cancelled) return;
        setTokenError(toSafeAuthErrorMessage(err, "verify"));
      } finally {
        if (!cancelled) {
          setIsVerifyingToken(false);
        }
      }
    }

    void runVerification();
    return () => {
      cancelled = true;
    };
  }, [alreadyVerified, refreshSession, token, urlError]);

  async function handleResend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (resendingRef.current) return;

    setResendError(null);
    setResendResult(null);

    const trimmed = email.trim().toLowerCase();
    if (!isValidAuthEmail(trimmed)) {
      setFieldError("Enter a valid email address.");
      return;
    }

    setFieldError(null);
    resendingRef.current = true;
    setIsResending(true);

    try {
      const callbackURL =
        typeof window !== "undefined"
          ? `${window.location.origin}/verify-email`
          : undefined;
      const response = await authClient.sendVerificationEmail({
        email: trimmed,
        callbackURL,
      });
      setResendResult(response);
    } catch (err) {
      setResendError(toSafeAuthErrorMessage(err, "verify"));
    } finally {
      resendingRef.current = false;
      setIsResending(false);
    }
  }

  return (
    <section
      aria-labelledby="verify-email-heading"
      className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        Account Verification
      </p>
      <h1
        id="verify-email-heading"
        className="mt-2 font-serif text-[32px] font-medium tracking-[-0.02em] text-[#111827]"
      >
        Verify your email address
      </h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[#6B7280]">
        Quill requires a verified email address before signing in or changing
        account security settings.
      </p>

      {isVerifyingToken && (
        <div
          role="status"
          aria-live="polite"
          className="mt-6 border border-[#E5E7EB] bg-[#FAFAF9] p-4 text-[14px] text-[#6B7280]"
        >
          Verifying your email link...
        </div>
      )}

      {tokenResult && (
        <div
          role="status"
          className="mt-6 border border-[#2563EB]/30 bg-[#FAFAF9] p-5 text-[14px] text-[#111827]"
        >
          <p className="font-medium">Email Verified</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B7280]">
            {tokenResult.message}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href="/login"
              className="inline-flex items-center border border-[#111827] bg-[#111827] px-5 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/account"
              className="inline-flex items-center border border-[#E5E7EB] bg-[#FFFFFF] px-5 py-2 text-[13px] font-medium text-[#111827] hover:border-[#111827] transition-colors"
            >
              Go to account
            </Link>
          </div>
        </div>
      )}

      {tokenError && (
        <div
          role="alert"
          className="mt-6 border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-[13px] text-[#991B1B]"
        >
          {tokenError}
        </div>
      )}

      <div className="mt-8 border-t border-[#E5E7EB] pt-6">
        <h2 className="font-serif text-[20px] font-medium text-[#111827]">
          Request a verification email
        </h2>
        <p className="mt-1.5 text-[13px] text-[#6B7280]">
          Enter your registered email address to request a fresh verification
          link.
        </p>

        {resendResult && (
          <div
            role="status"
            className="mt-4 border border-[#2563EB]/30 bg-[#FAFAF9] p-4 text-[13px] text-[#111827]"
          >
            <p className="font-medium">
              {resendResult.emailDeliveryConfigured
                ? "Verification Email Sent"
                : "Request Submitted"}
            </p>
            <p className="mt-1 text-[#6B7280]">{resendResult.message}</p>
            {!resendResult.emailDeliveryConfigured && !resendResult.isMockPreview && (
              <p className="mt-2 text-[12px] text-[#6B7280]">
                Note: Transactional verification email delivery is currently
                pending backend provider configuration.
              </p>
            )}
          </div>
        )}

        {resendError && (
          <div
            role="alert"
            className="mt-4 border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-[13px] text-[#991B1B]"
          >
            {resendError}
          </div>
        )}

        <form onSubmit={handleResend} className="mt-4 space-y-4" noValidate>
          <div>
            <label
              htmlFor="verify-resend-email"
              className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
            >
              Email Address
            </label>
            <input
              id="verify-resend-email"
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
            disabled={isResending}
            className="inline-flex items-center border border-[#111827] bg-[#FFFFFF] px-5 py-2.5 text-[13px] font-medium text-[#111827] hover:bg-[#111827] hover:text-[#FFFFFF] disabled:opacity-60 transition-colors"
          >
            {isResending ? "Sending request..." : "Send verification email"}
          </button>
        </form>
      </div>

      <div className="mt-8 border-t border-[#E5E7EB] pt-5 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#6B7280]">
        <Link
          href="/login"
          className="font-medium text-[#111827] underline underline-offset-4 hover:text-[#2563EB]"
        >
          Back to sign in
        </Link>
        <Link href="/register" className="hover:text-[#111827] transition-colors">
          Create a new account
        </Link>
      </div>
    </section>
  );
}
