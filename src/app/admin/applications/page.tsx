import type { Metadata } from "next";
import { AdminApplicationsView } from "@/components/admin/AdminApplicationsView";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Writer Applications",
    description: "Review incoming contributor applications submitted to Quill.",
    path: "/admin/applications",
  }),
  robots: { index: false, follow: false },
};

export default function AdminApplicationsPage() {
  return <AdminApplicationsView />;
}
