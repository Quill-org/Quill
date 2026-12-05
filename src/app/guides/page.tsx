import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/AsyncFeedback";
import { EmptyState } from "@/components/EmptyState";
import { GuidesErrorState } from "@/components/GuidesErrorState";
import { GuidesSection } from "@/components/GuidesSection";
import { toSafeGuidesErrorMessage } from "@/lib/api";
import { buildPageMetadata } from "@/lib/site";
import { runServiceResult } from "@/services";
import { getServerAllGuides as getAllGuides } from "@/server/services/public-read.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Guides & Explainers",
  description:
    "Practical guides and reference explainers on applications, scholarships, academic CVs, and research grants.",
  path: "/guides",
});

async function GuidesContent() {
  const result = await runServiceResult(() => getAllGuides());

  if (!result.ok) {
    return (
      <GuidesErrorState message={toSafeGuidesErrorMessage(result.error)} />
    );
  }

  if (result.data.length === 0) {
    return (
      <EmptyState
        title="No published guides yet"
        description="Practical guides and reference explainers will appear here once published."
      />
    );
  }

  return (
    <GuidesSection
      guides={result.data}
      showHeader={false}
      labelledBy="guides-page-heading"
    />
  );
}

export default function GuidesPage() {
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

      <Suspense
        fallback={
          <div className="pt-8">
            <LoadingState message="Loading guides and explainers..." />
          </div>
        }
      >
        <GuidesContent />
      </Suspense>
    </div>
  );
}
