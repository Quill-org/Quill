"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { sanitizeRedirectPath } from "@/lib/auth";
import { isAuthorizedAdminRole } from "@/lib/admin";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { useAuth } from "../AuthProvider";

interface AdminGuardProps {
  children: ReactNode;
}

export function AdminGuard({ children }: AdminGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { status, user, errorMessage, isSigningOutRedirect, refreshSession } =
    useAuth();

  const safeTarget = sanitizeRedirectPath(pathname || "/admin", "/admin");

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
            ? "Verifying your administrator session..."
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
        title="Unable to verify administrator access"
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

  if (!user || !isAuthorizedAdminRole(user.role)) {
    return (
      <div
        role="alert"
        className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Administration Restricted
        </p>
        <h2 className="mt-2 font-serif text-[26px] font-medium text-[#111827]">
          Administrator Role Required
        </h2>
        <p className="mt-2 text-[14px] leading-relaxed text-[#6B7280]">
          Your account is currently signed in with the{" "}
          <span className="font-medium text-[#111827]">
            {user?.role ?? "reader"}
          </span>{" "}
          role. Only verified Quill administrators can access user management,
          audit logs, and administrative controls.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          {user?.role === "editor" ? (
            <Link
              href="/editorial"
              className="inline-flex items-center border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
            >
              Go to Editorial Desk
            </Link>
          ) : user?.role === "writer" ? (
            <Link
              href="/writer"
              className="inline-flex items-center border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
            >
              Go to Writer Workspace
            </Link>
          ) : (
            <Link
              href="/account"
              className="inline-flex items-center border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
            >
              Return to Account
            </Link>
          )}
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
          Please verify your administrator email address before managing roles,
          accounts, or site settings.
        </p>
        <div className="mt-6">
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
