import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  CheckSquare,
  MapPin,
} from "lucide-react";
import { LoadingState } from "@/components/AsyncFeedback";
import { ContentEngagementActions } from "@/components/engagement/ContentEngagementActions";
import { ReportContentSection } from "@/components/engagement/ReportContentSection";
import { MarkdownArticle } from "@/components/MarkdownArticle";
import { OpportunityErrorState } from "@/components/OpportunityErrorState";
import { toSafeOpportunityErrorMessage } from "@/lib/api";
import { toIsoDateString } from "@/lib/date";
import { getQuillDataSource } from "@/lib/env";
import { SITE_NAME } from "@/lib/site";
import { runServiceResult } from "@/services";
import {
  getServerAllOpportunities as getAllOpportunities,
  getServerOpportunityBySlug as getOpportunityBySlug,
  shouldUseDirectDatabaseReads,
} from "@/server/services/public-read.service";

export const dynamic = "force-dynamic";
export const dynamicParams = true;

interface OpportunityDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  if (getQuillDataSource() === "api" || shouldUseDirectDatabaseReads()) {
    return [];
  }
  const opportunities = await getAllOpportunities();
  return opportunities.map((item) => ({ slug: item.slug }));
}

export async function generateMetadata({
  params,
}: OpportunityDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await runServiceResult(() => getOpportunityBySlug(slug));

  if (!result.ok) {
    return { title: "Opportunity" };
  }

  const opportunity = result.data;
  if (!opportunity) return { title: "Opportunity Not Found" };

  const path = `/opportunities/${opportunity.slug}`;

  return {
    title: opportunity.title,
    description: opportunity.summary,
    alternates: {
      canonical: path,
    },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: opportunity.title,
      description: opportunity.summary,
      url: path,
    },
    twitter: {
      card: "summary",
      title: opportunity.title,
      description: opportunity.summary,
    },
  };
}

async function OpportunityDetailContent({ slug }: { slug: string }) {
  const result = await runServiceResult(() => getOpportunityBySlug(slug));

  if (!result.ok) {
    return (
      <OpportunityErrorState
        showBackLink
        message={toSafeOpportunityErrorMessage(result.error)}
      />
    );
  }

  const opportunity = result.data;
  if (!opportunity) {
    notFound();
  }

  return (
    <>
      <Link
        href="/opportunities"
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#6B7280] hover:text-[#2563EB] transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Opportunities</span>
      </Link>

      <header className="mt-6 border-b border-[#E5E7EB] pb-8">
        <span className="inline-block border border-[#E5E7EB] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#2563EB]">
          {opportunity.type}
        </span>

        <h1 className="mt-4 font-serif text-[32px] sm:text-[40px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.15]">
          {opportunity.title}
        </h1>

        <p className="mt-2 text-[16px] font-medium text-[#111827]">
          {opportunity.organization}
        </p>

        <p className="mt-4 text-[17px] leading-[1.65] text-[#6B7280]">
          {opportunity.summary}
        </p>

        <ContentEngagementActions
          target={{
            contentType: "opportunity",
            contentId: opportunity.id ?? opportunity.slug,
            slug: opportunity.slug,
            title: opportunity.title,
            summary: opportunity.summary,
            opportunityType: opportunity.type.toLowerCase(),
            providerName: opportunity.organization,
          }}
          variant="detail"
        />
      </header>

      <div className="mt-8 grid grid-cols-1 gap-4 border border-[#E5E7EB] bg-[#FFFFFF] p-5 sm:p-6 sm:grid-cols-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
            Deadline
          </p>
          <p className="mt-1.5 flex items-center gap-2 text-[14px] font-medium text-[#111827]">
            <Calendar className="h-4 w-4 text-[#2563EB]" />
            <time dateTime={toIsoDateString(opportunity.deadline)}>
              {opportunity.deadline}
            </time>
          </p>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
            Location
          </p>
          <p className="mt-1.5 flex items-center gap-2 text-[14px] font-medium text-[#111827]">
            <MapPin className="h-4 w-4 text-[#6B7280]" />
            <span>{opportunity.location}</span>
          </p>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#6B7280]">
            Support
          </p>
          <p className="mt-1.5 text-[14px] font-medium text-[#111827]">
            {opportunity.funding ?? "Details in program overview"}
          </p>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-5 text-[16px] leading-[1.75] text-[#111827]">
          <div>
            <h2 className="font-serif text-[24px] font-medium text-[#111827]">
              Program Overview
            </h2>
            {opportunity.eligibility && (
              <p className="mt-2 text-[14px] text-[#6B7280]">
                Eligibility: {opportunity.eligibility}
              </p>
            )}
          </div>

          {opportunity.descriptionMarkdown ? (
            <MarkdownArticle markdown={opportunity.descriptionMarkdown} />
          ) : opportunity.details.length > 0 ? (
            opportunity.details.map((paragraph, idx) => (
              <p key={idx}>{paragraph}</p>
            ))
          ) : (
            <p className="text-[15px] text-[#6B7280]">
              Detailed program notes are available on the official application
              page.
            </p>
          )}

          {opportunity.benefitsMarkdown && (
            <div className="pt-4 border-t border-[#E5E7EB]">
              <h3 className="font-serif text-[20px] font-medium text-[#111827] mb-3">
                Funding &amp; Benefits
              </h3>
              <MarkdownArticle markdown={opportunity.benefitsMarkdown} />
            </div>
          )}
        </div>

        <aside className="lg:col-span-5">
          <div className="border border-[#E5E7EB] bg-[#FFFFFF] p-6">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#111827]">
              Application Checklist
            </h2>

            {opportunity.applicationChecklist.length > 0 ? (
              <ul className="mt-4 space-y-3 text-[14px] leading-relaxed text-[#111827]">
                {opportunity.applicationChecklist.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-[13px] leading-relaxed text-[#6B7280]">
                Review full submission requirements directly on the official
                program portal before applying.
              </p>
            )}

            <div className="mt-6 pt-5 border-t border-[#E5E7EB]">
              {opportunity.applicationUrl ? (
                <a
                  href={opportunity.applicationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 border border-[#111827] bg-[#FFFFFF] px-4 py-2.5 text-[13px] font-medium text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors"
                >
                  <span>Visit official application page</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              ) : (
                <p className="text-[12px] leading-relaxed text-[#6B7280]">
                  No direct external application link has been listed for this
                  opportunity.
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>

      <ReportContentSection
        contentType="opportunity"
        contentId={opportunity.id ?? opportunity.slug}
        contentTitle={opportunity.title}
      />
    </>
  );
}

export default async function OpportunityDetailPage({
  params,
}: OpportunityDetailPageProps) {
  const { slug } = await params;

  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-14">
      <Suspense
        fallback={<LoadingState message="Loading opportunity brief..." />}
      >
        <OpportunityDetailContent slug={slug} />
      </Suspense>
    </div>
  );
}
