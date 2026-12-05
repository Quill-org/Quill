"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  authClient,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  sanitizeRedirectPath,
  toSafeAuthErrorMessage,
  validateSignUpInput,
  type SignUpFieldErrors,
} from "@/lib/auth";
import type { SignUpReaderResult } from "@/types/auth";
import { useAuth } from "../AuthProvider";
import { GoogleSignInButton } from "./GoogleSignInButton";

export function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status, isMockPreview } = useAuth();

  const safeNext = sanitizeRedirectPath(searchParams.get("next"), "/");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<SignUpFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<SignUpReaderResult | null>(null);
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
    setResult(null);

    const validation = validateSignUpInput({
      name,
      email,
      password,
      confirmPassword,
    });
    if (!validation.valid || !validation.data) {
      setFieldErrors(validation.fieldErrors);
      setSubmitError(validation.message || "Please review all fields.");
      return;
    }

    setFieldErrors({});
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const callbackURL =
        typeof window !== "undefined"
          ? `${window.location.origin}/verify-email`
          : undefined;
      const signUpResult = await authClient.signUpReader({
        ...validation.data,
        confirmPassword,
        callbackURL,
      });

      setResult(signUpResult);
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      setSubmitError(toSafeAuthErrorMessage(err, "sign-up"));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="register-heading"
      className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        Reader Membership
      </p>
      <h1
        id="register-heading"
        className="mt-2 font-serif text-[32px] font-medium tracking-[-0.02em] text-[#111827]"
      >
        Create a Reader Account
      </h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[#6B7280]">
        Public registration creates a standard Quill reader account. Email
        verification is required before signing in.
      </p>

      {isMockPreview && (
        <div
          role="note"
          className="mt-5 border border-[#E5E7EB] bg-[#FAFAF9] px-4 py-3 text-[13px] text-[#6B7280]"
        >
          Mock data mode is active. Registration runs as a local preview and
          does not create a live account on the backend.
        </div>
      )}

      {result && (
        <div
          role="status"
          className="mt-6 border border-[#2563EB]/30 bg-[#FAFAF9] p-5 text-[14px] text-[#111827]"
        >
          <p className="font-medium">
            {result.isMockPreview
              ? "Preview Registration Recorded"
              : "Verification Required"}
          </p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B7280]">
            {result.message}
          </p>
          {!result.emailDeliveryConfigured && (
            <p className="mt-2 text-[12px] leading-relaxed text-[#6B7280]">
              Note: Transactional verification email delivery is currently
              pending backend provider setup.
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-3 text-[13px]">
            <Link
              href="/login"
              className="inline-flex items-center border border-[#111827] bg-[#111827] px-4 py-2 font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
            >
              Go to sign in
            </Link>
            <Link
              href={`/verify-email?email=${encodeURIComponent(result.user.email)}`}
              className="inline-flex items-center border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2 font-medium text-[#111827] hover:border-[#111827] transition-colors"
            >
              Email verification page
            </Link>
          </div>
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

      <div className="mt-6">
        <GoogleSignInButton
          nextPath={safeNext}
          label="Continue with Google"
          onError={setSubmitError}
        />
        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#E5E7EB]" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
            or register with email
          </span>
          <div className="h-px flex-1 bg-[#E5E7EB]" />
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <div>
          <label
            htmlFor="register-name"
            className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
          >
            Full Name
          </label>
          <input
            id="register-name"
            name="name"
            type="text"
            autoComplete="name"
            required
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (fieldErrors.name) {
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.name)}
            placeholder="Ada Lovelace"
            className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
          />
          {fieldErrors.name && (
            <p className="mt-1.5 text-[12px] text-[#991B1B]">
              {fieldErrors.name}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="register-email"
            className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
          >
            Email Address
          </label>
          <input
            id="register-email"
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="register-password"
              className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
            >
              Password
            </label>
            <input
              id="register-password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              maxLength={MAX_PASSWORD_LENGTH}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.password)}
              placeholder={`${MIN_PASSWORD_LENGTH}+ characters`}
              className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
            />
            {fieldErrors.password && (
              <p className="mt-1.5 text-[12px] text-[#991B1B]">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="register-confirm-password"
              className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
            >
              Confirm Password
            </label>
            <input
              id="register-confirm-password"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                if (fieldErrors.confirmPassword) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    confirmPassword: undefined,
                  }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              placeholder="Re-enter password"
              className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
            />
            {fieldErrors.confirmPassword && (
              <p className="mt-1.5 text-[12px] text-[#991B1B]">
                {fieldErrors.confirmPassword}
              </p>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex w-full sm:w-auto items-center justify-center border border-[#111827] bg-[#111827] px-6 py-2.5 text-[14px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-60 transition-colors"
        >
          {isSubmitting ? "Creating account..." : "Create reader account"}
        </button>
      </form>

      <div className="mt-8 border-t border-[#E5E7EB] pt-5 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#6B7280]">
        <span>Already have a verified account?</span>
        <Link
          href={
            safeNext !== "/"
              ? `/login?next=${encodeURIComponent(safeNext)}`
              : "/login"
          }
          className="font-medium text-[#111827] underline underline-offset-4 hover:text-[#2563EB]"
        >
          Sign in instead
        </Link>
      </div>
    </section>
  );
}
