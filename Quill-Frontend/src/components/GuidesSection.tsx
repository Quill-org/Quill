import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { toIsoDateString } from "@/lib/date";
import { Article } from "@/types/content";
import { SectionHeader } from "./SectionHeader";

interface GuidesSectionProps {
  guides: Article[];
  showHeader?: boolean;
  labelledBy?: string;
}

export function GuidesSection({
  guides,
  showHeader = true,
  labelledBy,
}: GuidesSectionProps) {
  if (guides.length === 0) return null;

  const headingReference = showHeader ? "guides-heading" : labelledBy;

  return (
    <section
      aria-labelledby={headingReference}
      className={showHeader ? "pt-16 sm:pt-20" : "pt-8"}
    >
      {showHeader && (
        <SectionHeader
          headingId="guides-heading"
          eyebrow="Reference"
          title="Guides & Explainers"
          subtitle="Structured field notes and practical reference briefs for applicants, scholars, and researchers."
          href="/guides"
          linkLabel="Browse all guides"
        />
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 border-t border-l border-[#E5E7EB]">
        {guides.map((guide, index) => {
          const itemNumber = String(index + 1).padStart(2, "0");

          return (
            <article
              key={guide.slug}
              className="group flex flex-col justify-between p-6 sm:p-8 border-r border-b border-[#E5E7EB] bg-[#FFFFFF]"
            >
              <div>
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[12px] font-medium text-[#2563EB]">
                      {itemNumber}
                    </span>
                    <span className="text-[#E5E7EB]">/</span>
                    <span className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#6B7280]">
                      {guide.category}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-[#6B7280]">
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>{guide.readingTime}</span>
                  </span>
                </div>

                <h3 className="mt-4 font-serif text-[22px] sm:text-[24px] font-medium tracking-[-0.015em] text-[#111827] leading-[1.25]">
                  <Link
                    href={`/articles/${guide.slug}`}
                    className="hover:text-[#2563EB] transition-colors"
                  >
                    {guide.title}
                  </Link>
                </h3>

                <p className="mt-3 text-[14px] sm:text-[15px] leading-[1.65] text-[#6B7280]">
                  {guide.excerpt}
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-[#E5E7EB] flex items-center justify-between text-[13px]">
                <time
                  dateTime={toIsoDateString(guide.publishedAt)}
                  className="text-[#6B7280]"
                >
                  Updated {guide.publishedAt}
                </time>
                <Link
                  href={`/articles/${guide.slug}`}
                  className="inline-flex items-center gap-1.5 font-medium text-[#111827] group-hover:text-[#2563EB] transition-colors"
                >
                  <span>Read guide</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
