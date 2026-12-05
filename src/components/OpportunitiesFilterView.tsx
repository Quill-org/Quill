"use client";

import { useState } from "react";
import { Opportunity, OpportunityType } from "@/types/content";
import { EmptyState } from "./EmptyState";
import { FilterBar } from "./FilterBar";
import { OpportunityRow } from "./OpportunityRow";

interface OpportunitiesFilterViewProps {
  opportunities: Opportunity[];
}

const TYPE_OPTIONS: readonly ("All" | OpportunityType)[] = [
  "All",
  "Scholarship",
  "Fellowship",
  "Grant",
  "Internship",
];

export function OpportunitiesFilterView({
  opportunities,
}: OpportunitiesFilterViewProps) {
  const [selectedType, setSelectedType] = useState<"All" | OpportunityType>(
    "All"
  );

  const filtered =
    selectedType === "All"
      ? opportunities
      : opportunities.filter((item) => item.type === selectedType);

  return (
    <div>
      <FilterBar
        options={TYPE_OPTIONS}
        selected={selectedType}
        onSelect={setSelectedType}
        ariaLabel="Filter opportunities by type"
      />

      {filtered.length > 0 ? (
        <div className="mt-8 border border-[#E5E7EB] bg-[#FFFFFF] divide-y divide-[#E5E7EB]">
          {filtered.map((item) => (
            <OpportunityRow
              key={item.slug}
              opportunity={item}
              variant="detailed"
              headingLevel="h2"
            />
          ))}
        </div>
      ) : opportunities.length === 0 ? (
        <EmptyState
          title="No open opportunities right now"
          description="Verified scholarships, fellowships, grants, and internships will appear here when open."
        />
      ) : (
        <EmptyState
          title="No opportunities match this category"
          description={`No active "${selectedType}" listings are currently available.`}
          actionLabel="Show all opportunities"
          onAction={() => setSelectedType("All")}
        />
      )}
    </div>
  );
}
