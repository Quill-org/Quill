"use client";

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Search } from "lucide-react";
import { PRIMARY_NAV_LINKS } from "@/data/navigation";
import { AuthNavControls } from "./auth/AuthNavControls";
import { QuillLogo } from "./QuillLogo";
import { MobileNavigation } from "./MobileNavigation";

const SearchModal = dynamic(
  () => import("./SearchModal").then((mod) => mod.SearchModal),
  { ssr: false }
);

export function Navbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchButtonRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#E5E7EB] bg-[#FFFFFF]/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-6 lg:gap-8">
            <Link
              href="/"
              className="shrink-0 rounded-[4px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              aria-label="Quill home"
            >
              <QuillLogo />
            </Link>

            <nav className="hidden md:flex items-center gap-5 lg:gap-7 shrink-0" aria-label="Primary">
              {PRIMARY_NAV_LINKS.map((item) => {
                const isActive =
                  item.href === "/"
                    ? pathname === "/"
                    : pathname.startsWith(item.href);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`relative py-1 text-[14px] font-medium transition-colors ${
                      isActive
                        ? "text-[#2563EB]"
                        : "text-[#6B7280] hover:text-[#111827]"
                    }`}
                  >
                    {item.label}
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 -bottom-[19px] h-[2px] bg-[#2563EB]"
                      />
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              ref={searchButtonRef}
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3 text-[13px] font-medium text-[#6B7280] hover:border-[#111827] hover:text-[#111827] transition-colors cursor-pointer"
              aria-label="Open search"
            >
              <Search className="h-4 w-4 text-[#111827]" />
              <span className="hidden sm:inline">Search</span>
            </button>

            <AuthNavControls />

            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] text-[#111827] hover:border-[#111827] transition-colors md:hidden cursor-pointer"
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      <MobileNavigation
        isOpen={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onOpenSearch={() => setSearchOpen(true)}
      />

      {searchOpen && (
        <SearchModal
          isOpen={searchOpen}
          onClose={() => setSearchOpen(false)}
          fallbackFocusRef={searchButtonRef}
        />
      )}
    </>
  );
}
