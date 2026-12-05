import type { Metadata } from "next";
import { DraftEditor } from "@/components/writer/DraftEditor";
import { WriterGuard } from "@/components/writer/WriterGuard";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "New Draft",
    description: "Create a new Quill editorial draft.",
    path: "/writer/drafts/new",
  }),
  robots: { index: false, follow: false },
};

export default function NewWriterDraftPage() {
  return (
    <div className="mx-auto max-w-[1400px] px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-16">
      <header className="border-b border-[#E5E7EB] pb-5 mb-6">
        <h1 className="font-serif text-[32px] sm:text-[38px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]">
          Create New Draft
        </h1>
        <p className="mt-2 text-[15px] text-[#6B7280]">
          Compose your piece section by section. All new drafts start privately in draft status.
        </p>
      </header>

      <WriterGuard>
        <DraftEditor mode="create" />
      </WriterGuard>
    </div>
  );
}
