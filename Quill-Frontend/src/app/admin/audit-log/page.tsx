import type { Metadata } from "next";
import { AuditLogTable } from "@/components/admin/AuditLogTable";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Administrative Audit Log",
    description:
      "Read-only administrative and editorial audit log viewer.",
    path: "/admin/audit-log",
  }),
  robots: { index: false, follow: false },
};

export default function AdminAuditLogPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-serif text-[24px] font-medium text-[#111827]">
          Audit Trail
        </h2>
        <p className="mt-1 text-[13px] text-[#6B7280]">
          Filter and inspect immutable records of role updates, suspensions, settings changes, and content governance events.
        </p>
      </div>
      <AuditLogTable />
    </div>
  );
}
