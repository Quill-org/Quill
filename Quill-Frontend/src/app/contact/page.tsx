import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = buildPageMetadata({
  title: "Contact",
  description:
    "How to reach the Quill editorial desk for tips, corrections, and opportunity submissions.",
  path: "/contact",
});

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <header className="border-b border-[#E5E7EB] pb-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Editorial Desk
        </p>
        <h1 className="mt-2 font-serif text-[36px] sm:text-[42px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]">
          Contact Quill
        </h1>
        <p className="mt-4 text-[17px] leading-[1.65] text-[#6B7280]">
          Reach our editors with story tips, factual corrections, or verified
          scholarship and fellowship announcements.
        </p>
      </header>

      <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2">
        <div className="border border-[#E5E7EB] bg-[#FFFFFF] p-6">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
            Editorial &amp; Corrections
          </h2>
          <p className="mt-2 font-serif text-[20px] font-medium text-[#111827]">
            Newsroom Desk
          </p>
          <p className="mt-2 text-[14px] leading-relaxed text-[#6B7280]">
            For reporting inquiries, clarifications, or corrections to published
            articles and explainers.
          </p>
          <p className="mt-4 text-[14px] font-medium text-[#111827]">
            editorial@quill.example
          </p>
        </div>

        <div className="border border-[#E5E7EB] bg-[#FFFFFF] p-6">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
            Opportunities Directory
          </h2>
          <p className="mt-2 font-serif text-[20px] font-medium text-[#111827]">
            Fellowships &amp; Grants
          </p>
          <p className="mt-2 text-[14px] leading-relaxed text-[#6B7280]">
            Universities, foundations, and research institutes may submit verified
            call-for-applications links for review.
          </p>
          <p className="mt-4 text-[14px] font-medium text-[#111827]">
            opportunities@quill.example
          </p>
        </div>
      </div>

      <p className="mt-8 border border-[#E5E7EB] bg-[#FFFFFF] px-5 py-4 text-[13px] text-[#6B7280]">
        Note: Direct web submission forms will be enabled once the Quill backend
        API is connected.
      </p>
    </div>
  );
}
