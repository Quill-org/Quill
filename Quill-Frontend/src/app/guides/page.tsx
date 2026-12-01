import type { Metadata } from "next";
import { GuidesSection } from "@/components/GuidesSection";
import { buildPageMetadata } from "@/lib/site";
import { getAllGuides } from "@/services";

export const metadata: Metadata = buildPageMetadata({
  title: "Guides & Explainers",
  description:
    "Practical guides and reference explainers on applications, scholarships, academic CVs, and research grants.",
  path: "/guides",
});

export default async function GuidesPage() {
  const guides = await getAllGuides();

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-12">
      <header className="border-b border-[#E5E7EB] pb-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Reference
        </p>
        <h1
          id="guides-page-heading"
          className="mt-2 font-serif text-[36px] sm:text-[42px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]"
        >
          Guides &amp; Explainers
        </h1>
        <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-[#6B7280]">
          Clear, step-by-step handbooks designed to help applicants, early-career
          researchers, and students navigate complex institutions.
        </p>
      </header>

      <GuidesSection
        guides={guides}
        showHeader={false}
        labelledBy="guides-page-heading"
      />
    </div>
  );
}
