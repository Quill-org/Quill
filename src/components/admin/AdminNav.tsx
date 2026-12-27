"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight } from "lucide-react";

const ADMIN_NAV_LINKS = [
  { href: "/admin", label: "Overview", exact: true },
  { href: "/admin/analytics", label: "Analytics", exact: false },
  { href: "/admin/applications", label: "Writer Apps", exact: false },
  { href: "/admin/users", label: "Users", exact: false },
  { href: "/admin/content", label: "Content", exact: false },
  { href: "/admin/audit-log", label: "Audit Log", exact: false },
  { href: "/admin/settings", label: "Settings", exact: false },
] as const;

export function AdminNav() {
  const pathname = usePathname() || "/admin";

  return (
    <div className="mb-8 border-b border-[#E5E7EB] pb-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
            Quill Administration
          </p>
          <h1 className="mt-1 font-serif text-[28px] sm:text-[34px] font-medium tracking-tight text-[#111827]">
            Platform Operations &amp; Governance
          </h1>
        </div>
        <Link
          href="/editorial"
          className="inline-flex items-center gap-1.5 border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#111827] hover:border-[#111827] transition-colors self-start"
        >
          Editorial Desk
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>

      <nav
        aria-label="Admin sections"
        className="mt-5 flex flex-wrap gap-2"
      >
        {ADMIN_NAV_LINKS.map((item) => {
          const isActive = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`border px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                isActive
                  ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                  : "border-[#E5E7EB] bg-[#FFFFFF] text-[#374151] hover:border-[#111827] hover:text-[#111827]"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
