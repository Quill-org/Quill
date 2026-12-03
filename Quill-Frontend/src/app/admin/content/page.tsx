import type { Metadata } from "next";
import { AdminContentView } from "@/components/admin/AdminContentView";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Admin Content Operations",
    description:
      "Review platform content across editorial statuses and manage safe publication metadata.",
    path: "/admin/content",
  }),
  robots: { index: false, follow: false },
};

export default function AdminContentPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-serif text-[24px] font-medium text-[#111827]">
          Content Inventory &amp; Metadata
        </h2>
        <p className="mt-1 text-[13px] text-[#6B7280]">
          Inspect articles, news, guides, and discover pieces across all editorial stages without bypassing workflow states.
        </p>
      </div>
      <AdminContentView />
    </div>
  );
}
