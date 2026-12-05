import type { Metadata } from "next";
import { EditorialGuard } from "@/components/editorial/EditorialGuard";
import { EditorialReviewWorkspace } from "@/components/editorial/EditorialReviewWorkspace";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Review Submission",
    description: "Inspect submission content, review history, and publishing controls.",
    path: "/editorial",
  }),
  robots: { index: false, follow: false },
};

export default async function EditorialSubmissionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <header className="border-b border-[#E5E7EB] pb-6 mb-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Editorial Review
        </p>
        <h1 className="mt-2 font-serif text-[34px] sm:text-[40px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]">
          Submission Review & Approval
        </h1>
        <p className="mt-2 text-[15px] text-[#6B7280]">
          Verify sourcing, readability, and Markdown formatting before approving
          or requesting contributor revisions.
        </p>
      </header>

      <EditorialGuard>
        <EditorialReviewWorkspace submissionId={id} />
      </EditorialGuard>
    </div>
  );
}
