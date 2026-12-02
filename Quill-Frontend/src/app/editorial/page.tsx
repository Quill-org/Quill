import type { Metadata } from "next";
import { EditorialDashboard } from "@/components/editorial/EditorialDashboard";
import { EditorialGuard } from "@/components/editorial/EditorialGuard";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Editorial Queue",
    description:
      "Review writer submissions, provide editorial feedback, and publish approved content.",
    path: "/editorial",
  }),
  robots: { index: false, follow: false },
};

export default function EditorialWorkspacePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <header className="border-b border-[#E5E7EB] pb-6 mb-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Editorial Desk
        </p>
        <h1 className="mt-2 font-serif text-[34px] sm:text-[40px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]">
          Editorial Queue & Publishing
        </h1>
        <p className="mt-2 text-[15px] text-[#6B7280]">
          Inspect submitted pieces, assign reviews, request revisions with clear
          feedback, and publish approved stories.
        </p>
      </header>

      <EditorialGuard>
        <EditorialDashboard />
      </EditorialGuard>
    </div>
  );
}
