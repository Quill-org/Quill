import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ArticleCard } from "@/components/ArticleCard";
import { LoadingState } from "@/components/AsyncFeedback";
import { DiscoverErrorState } from "@/components/DiscoverErrorState";
import { EmptyState } from "@/components/EmptyState";
import { toSafeDiscoverErrorMessage } from "@/lib/api";
import { buildPageMetadata } from "@/lib/site";
import { runServiceResult } from "@/services";
import { getServerDiscoverData as getDiscoverData } from "@/server/services/public-read.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = buildPageMetadata({
  title: "Discover",
  description:
    "Browse Quill's editorial archive across features, Nigerian and international news, guides, and opportunities.",
  path: "/discover",
});

async function DiscoverContent() {
  const result = await runServiceResult(() => getDiscoverData());

  if (!result.ok) {
    return (
      <DiscoverErrorState message={toSafeDiscoverErrorMessage(result.error)} />
    );
  }

  const { articles, opportunities } = result.data;
  const categories = Array.from(
    new Set(articles.map((article) => article.category))
  );

  if (articles.length === 0 && opportunities.length === 0) {
    return (
      <EmptyState
        title="No published content yet"
        description="Published stories, dispatches, practical guides, and active opportunities will appear here once available."
      />
    );
  }

  return (
    <>
      {categories.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-2">
          {categories.map((category) => (
            <span
              key={category}
              className="border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1 text-[12px] font-medium text-[#111827]"
            >
              {category}
            </span>
          ))}
        </div>
      )}

      <section className="mt-12">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3 mb-8">
          <h2 className="font-serif text-[26px] font-medium text-[#111827]">
            Complete Editorial Archive
          </h2>
          <span className="text-[13px] text-[#6B7280]">
            {articles.length}{" "}
            {articles.length === 1 ? "publication" : "publications"}
          </span>
        </div>

        {articles.length > 0 ? (
          <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-3">
            {articles.map((article) => (
              <ArticleCard
                key={article.slug}
                article={article}
                variant={article.image ? "editorial" : "dispatch"}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            title="No editorial publications yet"
            description="Published articles, news dispatches, and field guides will appear here once published."
          />
        )}
      </section>

      <section className="mt-16 border-t border-[#E5E7EB] pt-10">
        <div className="flex items-center justify-between mb-6">
          <h2 className="font-serif text-[26px] font-medium text-[#111827]">
            Open Opportunities Index
          </h2>
          <Link
            href="/opportunities"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#2563EB] hover:underline"
          >
            <span>Filter opportunities</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {opportunities.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {opportunities.map((item) => (
              <Link
                key={item.slug}
                href={`/opportunities/${item.slug}`}
                className="border border-[#E5E7EB] bg-[#FFFFFF] p-5 hover:border-[#111827] transition-colors"
              >
                <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#2563EB]">
                  {item.type} &middot; Deadline {item.deadline}
                </span>
                <h3 className="mt-2 font-serif text-[20px] font-medium text-[#111827] leading-snug">
                  {item.title}
                </h3>
                <p className="mt-1 text-[13px] text-[#6B7280]">
                  {item.organization}
                </p>
              </Link>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No open opportunities right now"
            description="Verified scholarships, fellowships, grants, and internships will appear here when open."
          />
        )}
      </section>
    </>
  );
}

export default function DiscoverPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-12">
      <header className="border-b border-[#E5E7EB] pb-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Index
        </p>
        <h1 className="mt-2 font-serif text-[36px] sm:text-[42px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]">
          Discover Quill
        </h1>
        <p className="mt-3 max-w-2xl text-[16px] leading-relaxed text-[#6B7280]">
          Explore all published stories, dispatches, practical guides, and active
          opportunities across our desks.
        </p>
      </header>

      <Suspense
        fallback={
          <div className="pt-8">
            <LoadingState message="Loading editorial archive..." />
          </div>
        }
      >
        <DiscoverContent />
      </Suspense>
    </div>
  );
}
