import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/AsyncFeedback";
import { EmptyState } from "@/components/EmptyState";
import { FeaturedArticle } from "@/components/FeaturedArticle";
import { GuidesSection } from "@/components/GuidesSection";
import { HomepageErrorState } from "@/components/HomepageErrorState";
import { JsonLd } from "@/components/JsonLd";
import { LatestStories } from "@/components/LatestStories";
import { NewsSection } from "@/components/NewsSection";
import { OpportunitiesSection } from "@/components/OpportunitiesSection";
import { toSafeHomepageErrorMessage } from "@/lib/api";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { runServiceResult } from "@/services";
import { getServerHomepageData as getHomepageData } from "@/server/services/public-read.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

async function HomepageContent() {
  const result = await runServiceResult(() => getHomepageData());

  if (!result.ok) {
    return (
      <HomepageErrorState
        message={toSafeHomepageErrorMessage(result.error)}
      />
    );
  }

  const {
    featuredArticle,
    latestStories,
    openOpportunities,
    newsArticles,
    guidesArticles,
  } = result.data;

  const isEmptyHomepage =
    !featuredArticle &&
    latestStories.length === 0 &&
    openOpportunities.length === 0 &&
    newsArticles.length === 0 &&
    guidesArticles.length === 0;

  if (isEmptyHomepage) {
    return (
      <EmptyState
        title="No published editorial content yet"
        description="Featured stories, dispatches, field guides, and verified opportunities will appear here once published."
      />
    );
  }

  return (
    <>
      <FeaturedArticle article={featuredArticle} />
      <LatestStories stories={latestStories} />
      <OpportunitiesSection opportunities={openOpportunities} />
      <NewsSection articles={newsArticles} />
      <GuidesSection guides={guidesArticles} />
    </>
  );
}

export default function HomePage() {
  const homeStructuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
      },
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: `${SITE_URL}/`,
        logo: {
          "@type": "ImageObject",
          url: `${SITE_URL}/icon.svg`,
        },
      },
    ],
  };

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-8">
      <JsonLd data={homeStructuredData} />
      <Suspense
        fallback={<LoadingState message="Loading editorial stories..." />}
      >
        <HomepageContent />
      </Suspense>
    </div>
  );
}
