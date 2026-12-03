import type { Metadata } from "next";
import { UserTable } from "@/components/admin/UserTable";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "User & Role Governance",
    description:
      "Search registered Quill users, filter by role or status, and inspect account access safely.",
    path: "/admin/users",
  }),
  robots: { index: false, follow: false },
};

export default function AdminUsersPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-serif text-[24px] font-medium text-[#111827]">
          User Directory &amp; Roles
        </h2>
        <p className="mt-1 text-[13px] text-[#6B7280]">
          Inspect accounts, assign roles with audit trail justification, and manage suspensions.
        </p>
      </div>
      <UserTable />
    </div>
  );
}
