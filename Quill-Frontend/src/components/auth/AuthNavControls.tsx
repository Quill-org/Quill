"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ClipboardCheck,
  LogOut,
  PenSquare,
  ShieldCheck,
  User,
} from "lucide-react";
import { isAuthorizedAdminRole } from "@/lib/admin";
import { isAuthorizedEditorialRole } from "@/lib/editorial";
import { useAuth } from "../AuthProvider";
import { isAuthorizedWriterRole } from "../writer/WriterGuard";

export function AuthNavControls() {
  const { status, user, isMutating, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  if (status === "loading") {
    return (
      <div
        aria-hidden="true"
        className="hidden sm:flex items-center gap-2"
      >
        <span className="h-10 w-24 border border-[#E5E7EB] bg-[#FAFAF9]" />
      </div>
    );
  }

  if (status === "authenticated" && user) {
    const isAccountPage = pathname.startsWith("/account");
    const isWriterPage = pathname.startsWith("/writer");
    const isEditorialPage = pathname.startsWith("/editorial");
    const isAdminPage = pathname.startsWith("/admin");
    const canWrite = isAuthorizedWriterRole(user.role);
    const canEditQueue = isAuthorizedEditorialRole(user.role);
    const canAdmin = isAuthorizedAdminRole(user.role);
    const firstName = user.name.trim().split(/\s+/)[0] || "Account";

    return (
      <div className="flex items-center gap-2">
        {canAdmin && (
          <Link
            href="/admin"
            className={`hidden md:inline-flex h-10 items-center gap-1.5 border px-3 text-[13px] font-medium transition-colors ${
              isAdminPage
                ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                : "border-[#E5E7EB] bg-[#FFFFFF] text-[#111827] hover:border-[#111827]"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Admin</span>
          </Link>
        )}
        {canEditQueue && (
          <Link
            href="/editorial"
            className={`hidden md:inline-flex h-10 items-center gap-1.5 border px-3 text-[13px] font-medium transition-colors ${
              isEditorialPage
                ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                : "border-[#E5E7EB] bg-[#FFFFFF] text-[#111827] hover:border-[#111827]"
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Editorial</span>
          </Link>
        )}
        {canWrite && (
          <Link
            href="/writer"
            className={`hidden md:inline-flex h-10 items-center gap-1.5 border px-3 text-[13px] font-medium transition-colors ${
              isWriterPage
                ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                : "border-[#E5E7EB] bg-[#FFFFFF] text-[#111827] hover:border-[#111827]"
            }`}
          >
            <PenSquare className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Writer</span>
          </Link>
        )}
        <Link
          href="/account"
          className={`inline-flex h-10 items-center gap-2 border px-3 text-[13px] font-medium transition-colors ${
            isAccountPage
              ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
              : "border-[#E5E7EB] bg-[#FFFFFF] text-[#111827] hover:border-[#111827]"
          }`}
        >
          <User className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="max-w-[96px] truncate">{firstName}</span>
        </Link>
        <button
          type="button"
          onClick={async () => {
            const outcome = await signOut();
            if (!outcome.ok) return;
            if (isAccountPage || isWriterPage || isEditorialPage || isAdminPage) {
              router.replace("/login");
            } else {
              router.refresh();
            }
          }}
          disabled={isMutating}
          className="hidden md:inline-flex h-10 items-center gap-1.5 border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-[13px] text-[#6B7280] hover:border-[#111827] hover:text-[#111827] disabled:opacity-50 transition-colors"
          aria-label="Sign out"
          title="Sign out"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden lg:inline">Sign out</span>
        </button>
      </div>
    );
  }

  return (
    <div className="hidden sm:flex items-center gap-2">
      <Link
        href="/login"
        className={`inline-flex h-10 items-center border px-3 text-[13px] font-medium transition-colors ${
          pathname === "/login"
            ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
            : "border-[#E5E7EB] bg-[#FFFFFF] text-[#111827] hover:border-[#111827]"
        }`}
      >
        Sign in
      </Link>
      <Link
        href="/register"
        className={`hidden lg:inline-flex h-10 items-center border px-3 text-[13px] font-medium transition-colors ${
          pathname === "/register"
            ? "border-[#2563EB] bg-[#2563EB] text-[#FFFFFF]"
            : "border-[#111827] bg-[#111827] text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB]"
        }`}
      >
        Join
      </Link>
    </div>
  );
}
