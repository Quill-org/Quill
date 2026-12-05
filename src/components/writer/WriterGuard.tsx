"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { sanitizeRedirectPath } from "@/lib/auth";
import type { AuthRole } from "@/types/auth";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { useAuth } from "../AuthProvider";

interface WriterGuardProps {
  children: ReactNode;
}

export function isAuthorizedWriterRole(
  role: AuthRole | string | null | undefined
): boolean {
  return role === "writer" || role === "editor" || role === "admin";
}

export function WriterGuard({ children }: WriterGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { status, user, errorMessage, isSigningOutRedirect, refreshSession } =
    useAuth();

  const safeTarget = sanitizeRedirectPath(pathname || "/writer", "/writer");

  useEffect(() => {
    if (status === "unauthenticated" && !isSigningOutRedirect) {
      router.replace(`/login?next=${encodeURIComponent(safeTarget)}`);
    }
  }, [isSigningOutRedirect, router, safeTarget, status]);

  if (status === "loading" || status === "unauthenticated") {
    return (
      <LoadingState
        message={
          status === "loading"
            ? "Verifying your writer workspace session..."
            : isSigningOutRedirect
              ? "Returning to Quill home..."
              : "Redirecting to sign in..."
        }
      />
    );
  }

  if (status === "error") {
    return (
      <ErrorState
        title="Unable to verify writer access"
        message={
          errorMessage ||
          "Could not verify your Quill session right now. Please try again."
        }
        onRetry={() => {
          void refreshSession({ authoritative: true });
        }}
      />
    );
  }

  if (!user || !isAuthorizedWriterRole(user.role)) {
    return (
      <div
        role="alert"
        className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Access Restricted
        </p>
        <h2 className="mt-2 font-serif text-[26px] font-medium text-[#111827]">
          Writer Role Required
        </h2>
        <p className="mt-2 text-[14px] leading-relaxed text-[#6B7280]">
          Your account is currently signed in with the{" "}
          <span className="font-medium text-[#111827]">
            {user?.role ?? "reader"}
          </span>{" "}
          role. Only authorized Quill contributors, editors, and administrators
          can access the writer workspace and manage drafts.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/account"
            className="inline-flex items-center border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
          >
            Return to Account
          </Link>
          <Link
            href="/contact"
            className="inline-flex items-center border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#111827] hover:border-[#111827] transition-colors"
          >
            Contact Editorial Team
          </Link>
        </div>
      </div>
    );
  }

  if (!user.emailVerified) {
    return (
      <div
        role="alert"
        className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Verification Required
        </p>
        <h2 className="mt-2 font-serif text-[26px] font-medium text-[#111827]">
          Verify your email address
        </h2>
        <p className="mt-2 text-[14px] leading-relaxed text-[#6B7280]">
          Please verify your email address before creating or editing drafts in
          the writer workspace.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href="/account"
            className="inline-flex items-center border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
          >
            Go to Account Settings
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
