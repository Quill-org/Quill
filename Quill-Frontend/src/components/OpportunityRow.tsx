import Link from "next/link";
import { ArrowUpRight, Calendar, MapPin } from "lucide-react";
import { toIsoDateString } from "@/lib/date";
import { Opportunity } from "@/types/content";
import type { EngagementTargetMeta } from "@/types/engagement";
import { ContentEngagementActions } from "./engagement/ContentEngagementActions";

function toOpportunityTargetMeta(opportunity: Opportunity): EngagementTargetMeta {
  return {
    contentType: "opportunity",
    contentId: opportunity.id ?? opportunity.slug,
    slug: opportunity.slug,
    title: opportunity.title,
    summary: opportunity.summary,
    opportunityType: opportunity.type.toLowerCase(),
    providerName: opportunity.organization,
  };
}

interface OpportunityRowProps {
  opportunity: Opportunity;
  variant?: "compact" | "detailed";
  headingLevel?: "h2" | "h3";
}

export function OpportunityRow({
  opportunity,
  variant = "compact",
  headingLevel = "h3",
}: OpportunityRowProps) {
  const HeadingTag = headingLevel;
  const deadlineIso = toIsoDateString(opportunity.deadline);
  const targetMeta = toOpportunityTargetMeta(opportunity);

  if (variant === "detailed") {
    return (
      <article className="grid grid-cols-1 gap-5 p-6 lg:grid-cols-12 lg:gap-8 hover:bg-[#FAFAF9] transition-colors">
        <div className="lg:col-span-2">
          <span className="inline-block border border-[#E5E7EB] bg-[#FAFAF9] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#2563EB]">
            {opportunity.type}
          </span>
        </div>

        <div className="lg:col-span-6">
          <HeadingTag className="font-serif text-[23px] font-medium tracking-[-0.015em] text-[#111827] leading-[1.24]">
            <Link
              href={`/opportunities/${opportunity.slug}`}
              className="hover:text-[#2563EB] transition-colors"
            >
              {opportunity.title}
            </Link>
          </HeadingTag>
          <p className="mt-1 text-[14px] font-medium text-[#111827]">
            {opportunity.organization}
          </p>
          <p className="mt-2.5 text-[14px] leading-relaxed text-[#6B7280]">
            {opportunity.summary}
          </p>
        </div>

        <div className="lg:col-span-4 flex flex-col justify-between gap-4 lg:border-l lg:border-[#E5E7EB] lg:pl-6">
          <div className="space-y-1.5 text-[13px] text-[#6B7280]">
            <div className="flex items-center gap-2 text-[#111827] font-medium">
              <Calendar className="h-3.5 w-3.5 text-[#6B7280] shrink-0" />
              <span>
                Deadline:{" "}
                <time dateTime={deadlineIso}>{opportunity.deadline}</time>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <MapPin className="h-3.5 w-3.5 text-[#6B7280] shrink-0" />
              <span>{opportunity.location}</span>
            </div>
            {opportunity.funding && (
              <p className="pt-1 text-[12px] text-[#6B7280]">
                {opportunity.funding}
              </p>
            )}
          </div>

          <div>
            <Link
              href={`/opportunities/${opportunity.slug}`}
              className="group inline-flex items-center gap-1.5 text-[13px] font-medium text-[#2563EB] hover:underline"
            >
              <span>Read full brief</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
            <ContentEngagementActions target={targetMeta} variant="compact" />
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="grid grid-cols-1 gap-4 p-5 sm:p-6 lg:grid-cols-12 lg:items-center lg:gap-6 hover:bg-[#FAFAF9] transition-colors">
      <div className="lg:col-span-2">
        <span className="inline-block border border-[#E5E7EB] bg-[#FAFAF9] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#2563EB]">
          {opportunity.type}
        </span>
      </div>

      <div className="lg:col-span-5">
        <HeadingTag className="font-serif text-[20px] sm:text-[21px] font-medium tracking-[-0.015em] text-[#111827] leading-[1.25]">
          <Link
            href={`/opportunities/${opportunity.slug}`}
            className="hover:text-[#2563EB] transition-colors"
          >
            {opportunity.title}
          </Link>
        </HeadingTag>
        <p className="mt-1 text-[14px] text-[#6B7280]">
          {opportunity.organization}
        </p>
      </div>

      <div className="lg:col-span-3 flex flex-col gap-1 text-[13px] text-[#6B7280]">
        <div className="flex items-center gap-2 text-[#111827] font-medium">
          <Calendar className="h-3.5 w-3.5 text-[#6B7280] shrink-0" />
          <span>
            Deadline: <time dateTime={deadlineIso}>{opportunity.deadline}</time>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <MapPin className="h-3.5 w-3.5 text-[#6B7280] shrink-0" />
          <span>{opportunity.location}</span>
        </div>
      </div>

      <div className="lg:col-span-2 lg:text-right">
        <Link
          href={`/opportunities/${opportunity.slug}`}
          className="group inline-flex items-center gap-1.5 text-[13px] font-medium text-[#111827] hover:text-[#2563EB] transition-colors"
        >
          <span>View details</span>
          <ArrowUpRight className="h-3.5 w-3.5 text-[#6B7280] group-hover:text-[#2563EB] transition-colors" />
        </Link>
        <ContentEngagementActions target={targetMeta} variant="compact" />
      </div>
    </article>
  );
}
