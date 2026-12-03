import type { Metadata } from "next";
import { AdminSettingsView } from "@/components/admin/AdminSettingsView";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Admin Site Settings",
    description:
      "Manage shared Quill publication branding, announcements, contact email, and staff roster.",
    path: "/admin/settings",
  }),
  robots: { index: false, follow: false },
};

export default function AdminSettingsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-serif text-[24px] font-medium text-[#111827]">
          Site Settings &amp; Governance
        </h2>
        <p className="mt-1 text-[13px] text-[#6B7280]">
          Update shared editorial configuration and review active editorial and admin leadership.
        </p>
      </div>
      <AdminSettingsView />
    </div>
  );
}
