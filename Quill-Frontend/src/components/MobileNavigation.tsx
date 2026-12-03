"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search, X } from "lucide-react";
import { PRIMARY_NAV_LINKS } from "@/data/navigation";
import { isAuthorizedAdminRole } from "@/lib/admin";
import { isAuthorizedEditorialRole } from "@/lib/editorial";
import { useAuth } from "./AuthProvider";
import { QuillLogo } from "./QuillLogo";
import { isAuthorizedWriterRole } from "./writer/WriterGuard";

interface MobileNavigationProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSearch: () => void;
}

export function MobileNavigation({
  isOpen,
  onClose,
  onOpenSearch,
}: MobileNavigationProps) {
  const pathname = usePathname();
  const { status, user, isMutating, signOutError, signOut } = useAuth();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 md:hidden bg-[#FAFAF9] flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile navigation"
    >
      <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 h-16 bg-[#FFFFFF]">
        <Link href="/" onClick={onClose} aria-label="Quill home">
          <QuillLogo />
        </Link>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-10 w-10 items-center justify-center border border-[#E5E7EB] bg-[#FFFFFF] text-[#111827] hover:border-[#111827] transition-colors"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-6">
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenSearch();
          }}
          className="mb-8 flex w-full items-center justify-between border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-3 text-left text-[14px] text-[#6B7280] hover:border-[#111827] transition-colors"
        >
          <span>Search articles, guides, opportunities...</span>
          <Search className="h-4 w-4 text-[#111827]" />
        </button>

        <nav aria-label="Mobile sections">
          <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280]">
            Sections
          </p>
          <ul className="divide-y divide-[#E5E7EB] border-y border-[#E5E7EB]">
            {PRIMARY_NAV_LINKS.map((item) => {
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onClose}
                    className={`flex items-center justify-between py-4 font-serif text-[22px] tracking-[-0.01em] transition-colors ${
                      isActive
                        ? "text-[#2563EB] font-medium"
                        : "text-[#111827] hover:text-[#2563EB]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {isActive && (
                      <span className="font-sans text-[11px] font-semibold uppercase tracking-[0.12em] text-[#2563EB]">
                        Current
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="mt-8 pt-6 border-t border-[#E5E7EB]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280] mb-3">
            Reader Account
          </p>
          {status === "loading" ? (
            <p className="text-[14px] text-[#6B7280]">Checking session...</p>
          ) : status === "authenticated" && user ? (
            <div className="flex flex-col gap-3">
              <p className="text-[13px] text-[#6B7280]">
                Signed in as{" "}
                <span className="font-medium text-[#111827]">{user.name}</span>
              </p>
              <div className="flex flex-wrap gap-3">
                {isAuthorizedAdminRole(user.role) && (
                  <Link
                    href="/admin"
                    onClick={onClose}
                    className="inline-flex items-center border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
                  >
                    Admin Desk
                  </Link>
                )}
                {isAuthorizedEditorialRole(user.role) && (
                  <Link
                    href="/editorial"
                    onClick={onClose}
                    className="inline-flex items-center border border-[#2563EB] bg-[#2563EB] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#111827] hover:border-[#111827] transition-colors"
                  >
                    Editorial Desk
                  </Link>
                )}
                {isAuthorizedWriterRole(user.role) && (
                  <Link
                    href="/writer"
                    onClick={onClose}
                    className="inline-flex items-center border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
                  >
                    Writer Desk
                  </Link>
                )}
                <Link
                  href="/account"
                  onClick={onClose}
                  className="inline-flex items-center border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#111827] hover:border-[#111827] transition-colors"
                >
                  Account Settings
                </Link>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={async () => {
                    const outcome = await signOut();
                    if (outcome.ok) {
                      onClose();
                    }
                  }}
                  className="inline-flex items-center border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-50 transition-colors"
                >
                  Sign out
                </button>
              </div>
              {signOutError && (
                <p role="alert" className="text-[12px] text-[#991B1B]">
                  {signOutError}
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Link
                href="/login"
                onClick={onClose}
                className="inline-flex items-center border border-[#111827] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                onClick={onClose}
                className="inline-flex items-center border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
              >
                Create account
              </Link>
            </div>
          )}
        </div>

        <div className="mt-8 pt-6 border-t border-[#E5E7EB]">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B7280] mb-3">
            Publication
          </p>
          <div className="flex gap-6 text-[14px] text-[#6B7280]">
            <Link
              href="/about"
              onClick={onClose}
              className="hover:text-[#111827] transition-colors"
            >
              About
            </Link>
            <Link
              href="/contact"
              onClick={onClose}
              className="hover:text-[#111827] transition-colors"
            >
              Contact
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
