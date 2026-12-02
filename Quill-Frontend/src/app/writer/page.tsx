import type { Metadata } from "next";
import { WriterDashboard } from "@/components/writer/WriterDashboard";
import { WriterGuard } from "@/components/writer/WriterGuard";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Writer Workspace",
    description: "Create, edit, preview, and manage your Quill editorial drafts.",
    path: "/writer",
  }),
  robots: { index: false, follow: false },
};

export default function WriterWorkspacePage() {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <header className="border-b border-[#E5E7EB] pb-6 mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Editorial Contributor Desk
        </p>
        <h1 className="mt-2 font-serif text-[34px] sm:text-[40px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]">
          Writer Workspace
        </h1>
        <p className="mt-2 text-[15px] text-[#6B7280]">
          Draft and refine articles, news dispatches, guides, and Discover
          features under your Quill byline.
        </p>
      </header>

      <WriterGuard>
        <WriterDashboard />
      </WriterGuard>
    </div>
  );
}
