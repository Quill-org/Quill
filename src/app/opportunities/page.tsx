import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/AsyncFeedback";
import { OpportunitiesFilterView } from "@/components/OpportunitiesFilterView";
import { OpportunityErrorState } from "@/components/OpportunityErrorState";
import { toSafeOpportunityErrorMessage } from "@/lib/api";
import { buildPageMetadata } from "@/lib/site";
import { runServiceResult } from "@/services";
import { getServerOpenOpportunities as getOpenOpportunities } from "@/server/services/public-read.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Opportunities",
  description:
    "Curated scholarships, fellowships, research grants, and internships with clear deadlines and eligibility notes.",
  path: "/opportunities",
});

async function OpportunitiesContent() {
  const result = await runServiceResult(() => getOpenOpportunities());

  if (!result.ok) {
    return (
      <OpportunityErrorState
        message={toSafeOpportunityErrorMessage(result.error)}
      />
    );
  }

  return <OpportunitiesFilterView opportunities={result.data} />;
}

export default function OpportunitiesPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-12">
      <header className="mb-8 max-w-2xl">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Directory
        </p>
        <h1 className="mt-2 font-serif text-[36px] sm:text-[42px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]">
          Opportunities
        </h1>
        <p className="mt-3 text-[16px] leading-relaxed text-[#6B7280]">
          Verified scholarships, research fellowships, reporting grants, and
          institutional internships—presented with clear eligibility and
          submission requirements.
        </p>
      </header>

      <Suspense
        fallback={<LoadingState message="Loading open opportunities..." />}
      >
        <OpportunitiesContent />
      </Suspense>
    </div>
  );
}
