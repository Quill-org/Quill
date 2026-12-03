import type { Metadata } from "next";
import { AdminDashboardView } from "@/components/admin/AdminDashboardView";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Admin Dashboard",
    description:
      "Quill administration overview, account role counts, content inventory, and recent audit activity.",
    path: "/admin",
  }),
  robots: { index: false, follow: false },
};

export default function AdminDashboardPage() {
  return <AdminDashboardView />;
}
