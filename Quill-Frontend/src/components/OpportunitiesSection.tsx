import { Opportunity } from "@/types/content";
import { OpportunityRow } from "./OpportunityRow";
import { SectionHeader } from "./SectionHeader";

interface OpportunitiesSectionProps {
  opportunities: Opportunity[];
}

export function OpportunitiesSection({
  opportunities,
}: OpportunitiesSectionProps) {
  if (opportunities.length === 0) return null;

  return (
    <section aria-labelledby="opportunities-heading" className="pt-16 sm:pt-20">
      <SectionHeader
        headingId="opportunities-heading"
        eyebrow="Directory"
        title="Selected Opportunities"
        subtitle="Verified scholarships, fellowships, research grants, and internships with upcoming deadlines."
        href="/opportunities"
        linkLabel="All opportunities"
      />

      <div className="border border-[#E5E7EB] bg-[#FFFFFF] divide-y divide-[#E5E7EB]">
        {opportunities.map((item) => (
          <OpportunityRow
            key={item.slug}
            opportunity={item}
            variant="compact"
            headingLevel="h3"
          />
        ))}
      </div>
    </section>
  );
}
