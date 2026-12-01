import type { Metadata } from "next";
import { FeaturedArticle } from "@/components/FeaturedArticle";
import { GuidesSection } from "@/components/GuidesSection";
import { JsonLd } from "@/components/JsonLd";
import { LatestStories } from "@/components/LatestStories";
import { NewsSection } from "@/components/NewsSection";
import { OpportunitiesSection } from "@/components/OpportunitiesSection";
import {
  getAllGuides,
  getFeaturedArticle,
  getLatestStories,
  getNewsArticles,
  getOpenOpportunities,
} from "@/services";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

export default async function HomePage() {
  const [
    featuredArticle,
    latestStories,
    openOpportunities,
    newsArticles,
    guidesArticles,
  ] = await Promise.all([
    getFeaturedArticle(),
    getLatestStories(),
    getOpenOpportunities(),
    getNewsArticles(),
    getAllGuides(),
  ]);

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
      <FeaturedArticle article={featuredArticle} />
      <LatestStories stories={latestStories} />
      <OpportunitiesSection opportunities={openOpportunities} />
      <NewsSection articles={newsArticles} />
      <GuidesSection guides={guidesArticles} />
    </div>
  );
}
