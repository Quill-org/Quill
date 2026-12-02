import type { Metadata } from "next";
import { DraftEditor } from "@/components/writer/DraftEditor";
import { WriterGuard } from "@/components/writer/WriterGuard";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Edit Draft",
    description: "Edit and preview your Quill editorial draft.",
    path: "/writer",
  }),
  robots: { index: false, follow: false },
};

export default async function EditWriterDraftPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <header className="border-b border-[#E5E7EB] pb-6 mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Writer Workspace
        </p>
        <h1 className="mt-2 font-serif text-[34px] sm:text-[40px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]">
          Edit Draft
        </h1>
        <p className="mt-2 text-[15px] text-[#6B7280]">
          Refine your draft headline, summary, safe Markdown body, and taxonomy.
        </p>
      </header>

      <WriterGuard>
        <DraftEditor mode="edit" draftId={id} />
      </WriterGuard>
    </div>
  );
}
