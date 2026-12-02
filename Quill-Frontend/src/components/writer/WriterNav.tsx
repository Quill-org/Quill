"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileEdit, FileText, UserCheck } from "lucide-react";

const WRITER_TABS = [
  { href: "/writer", label: "Drafts", matchExact: true, Icon: FileText },
  {
    href: "/writer/drafts/new",
    label: "New Draft",
    matchExact: true,
    Icon: FileEdit,
  },
  {
    href: "/writer/profile",
    label: "Writer Profile",
    matchExact: true,
    Icon: UserCheck,
  },
] as const;

export function WriterNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Writer workspace sections"
      className="flex flex-wrap items-center gap-2 border-b border-[#E5E7EB] pb-4 mb-8"
    >
      {WRITER_TABS.map(({ href, label, Icon }) => {
        const isActive =
          href === "/writer"
            ? pathname === "/writer"
            : pathname.startsWith(href);

        return (
          <Link
            key={href}
            href={href}
            className={`inline-flex items-center gap-2 border px-3.5 py-2 text-[13px] font-medium transition-colors ${
              isActive
                ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                : "border-[#E5E7EB] bg-[#FFFFFF] text-[#111827] hover:border-[#111827]"
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
