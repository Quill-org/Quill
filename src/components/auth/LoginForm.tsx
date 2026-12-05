"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  authClient,
  isEmailNotVerifiedError,
  sanitizeRedirectPath,
  toSafeAuthErrorMessage,
  validateSignInInput,
  type SignInFieldErrors,
} from "@/lib/auth";
import { useAuth } from "../AuthProvider";
import { GoogleSignInButton } from "./GoogleSignInButton";

function mapOAuthQueryError(rawError: string | null): string | null {
  if (!rawError) return null;
  const normalized = rawError.trim().toLowerCase();
  if (!normalized) return null;
  if (normalized.includes("access_denied")) {
    return "Google Sign-In was cancelled before completion.";
  }
  if (normalized.includes("banned") || normalized.includes("suspended")) {
    return "This account has been suspended. Contact the Quill editorial team if you believe this is an error.";
  }
  if (normalized.includes("unable_to_create_user") || normalized.includes("email")) {
    return "Unable to complete Google Sign-In because a verified Google email address is required.";
  }
  return "Google Sign-In could not be completed. Please try again.";
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status, isMockPreview, setAuthenticatedState, refreshSession } =
    useAuth();

  const safeNext = sanitizeRedirectPath(searchParams.get("next"), "/");
  const oauthError = mapOAuthQueryError(searchParams.get("error"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [fieldErrors, setFieldErrors] = useState<SignInFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);

  useEffect(() => {
    if (status === "authenticated") {
      router.replace(safeNext);
    }
  }, [router, safeNext, status]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;

    setSubmitError(null);
    setUnverifiedEmail(null);

    const validation = validateSignInInput({ email, password, rememberMe });
    if (!validation.valid || !validation.data) {
      setFieldErrors(validation.fieldErrors);
      setSubmitError(validation.message || "Check your sign-in details.");
      return;
    }

    setFieldErrors({});
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = await authClient.signInReader(validation.data);
      setAuthenticatedState(
        result.user,
        result.session,
        Boolean(result.isMockPreview)
      );
      const sessionConfirmed = await refreshSession({ authoritative: true });
      if (!sessionConfirmed) {
        setSubmitError(
          "Sign-in succeeded, but your browser could not confirm the session cookie. Check cookie settings or backend CORS trusted origins."
        );
        return;
      }
      router.replace(safeNext);
    } catch (err) {
      if (isEmailNotVerifiedError(err)) {
        setUnverifiedEmail(validation.data.email);
      }
      setSubmitError(toSafeAuthErrorMessage(err, "sign-in"));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  const displayedError = submitError || oauthError;

  return (
    <section
      aria-labelledby="login-heading"
      className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        Reader Sign In
      </p>
      <h1
        id="login-heading"
        className="mt-2 font-serif text-[32px] font-medium tracking-[-0.02em] text-[#111827]"
      >
        Sign in to Quill
      </h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[#6B7280]">
        Access your reader profile, active sessions, and account security
        settings.
      </p>

      {isMockPreview && (
        <div
          role="note"
          className="mt-5 border border-[#E5E7EB] bg-[#FAFAF9] px-4 py-3 text-[13px] text-[#6B7280]"
        >
          Mock data mode is active. Sign-in stays in local preview memory and
          does not connect to the live backend authentication server.
        </div>
      )}

      {displayedError && (
        <div
          role="alert"
          className="mt-6 border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-[13px] text-[#991B1B]"
        >
          <p>{displayedError}</p>
          {unverifiedEmail && (
            <p className="mt-2">
              <Link
                href={`/verify-email?email=${encodeURIComponent(unverifiedEmail)}`}
                className="font-medium text-[#111827] underline underline-offset-4 hover:text-[#2563EB]"
              >
                Go to email verification &rarr;
              </Link>
            </p>
          )}
        </div>
      )}

      <div className="mt-6 space-y-4">
        <GoogleSignInButton
          nextPath={safeNext}
          rememberMe={rememberMe}
          onError={setSubmitError}
        />

        <label className="flex items-start gap-2.5 border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[13px] text-[#374151] cursor-pointer">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(event) => setRememberMe(event.target.checked)}
            className="mt-0.5 h-4 w-4 border border-[#E5E7EB] accent-[#111827]"
          />
          <span>
            <span className="font-medium text-[#111827]">
              Keep me signed in on this browser
            </span>
            <span className="block text-[12px] text-[#6B7280]">
              Applies to Google and email sign-in (30 days unless you sign out).
            </span>
          </span>
        </label>

        <div className="py-1 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#E5E7EB]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
            or continue with email
          </span>
          <div className="h-px flex-1 bg-[#E5E7EB]" />
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label
            htmlFor="login-email"
            className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
          >
            Email Address
          </label>
          <input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (fieldErrors.email) {
                setFieldErrors((prev) => ({ ...prev, email: undefined }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.email)}
            placeholder="reader@example.com"
            className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
          />
          {fieldErrors.email && (
            <p className="mt-1.5 text-[12px] text-[#991B1B]">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label
              htmlFor="login-password"
              className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827]"
            >
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-[12px] text-[#6B7280] hover:text-[#2563EB] transition-colors"
            >
              Forgot password?
            </Link>
          </div>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (fieldErrors.password) {
                setFieldErrors((prev) => ({ ...prev, password: undefined }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.password)}
            placeholder="Enter your password"
            className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
          />
          {fieldErrors.password && (
            <p className="mt-1.5 text-[12px] text-[#991B1B]">
              {fieldErrors.password}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex w-full sm:w-auto items-center justify-center border border-[#111827] bg-[#111827] px-6 py-2.5 text-[14px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-60 transition-colors"
        >
          {isSubmitting ? "Signing in..." : "Sign in"}
        </button>
      </form>

      <div className="mt-8 border-t border-[#E5E7EB] pt-5 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#6B7280]">
        <span>New to Quill?</span>
        <Link
          href={
            safeNext !== "/"
              ? `/register?next=${encodeURIComponent(safeNext)}`
              : "/register"
          }
          className="font-medium text-[#111827] underline underline-offset-4 hover:text-[#2563EB]"
        >
          Create a reader account
        </Link>
      </div>
    </section>
  );
}
