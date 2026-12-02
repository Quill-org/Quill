import type { Metadata } from "next";
import { WriterGuard } from "@/components/writer/WriterGuard";
import { WriterProfileEditor } from "@/components/writer/WriterProfileEditor";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Writer Profile",
    description: "Manage your contributor byline and biography.",
    path: "/writer/profile",
  }),
  robots: { index: false, follow: false },
};

export default function WriterProfilePage() {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <header className="border-b border-[#E5E7EB] pb-6 mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Writer Workspace
        </p>
        <h1 className="mt-2 font-serif text-[34px] sm:text-[40px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]">
          Contributor Profile
        </h1>
        <p className="mt-2 text-[15px] text-[#6B7280]">
          Update your editorial byline name, role title, biography, and avatar
          used across your drafts.
        </p>
      </header>

      <WriterGuard>
        <WriterProfileEditor />
      </WriterGuard>
    </div>
  );
}
