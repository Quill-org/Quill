import type { MetadataRoute } from "next";
import { toIsoDateString } from "@/lib/date";
import { SITE_URL } from "@/lib/site";
import { getAllArticles, getAllOpportunities } from "@/services";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [articles, opportunities] = await Promise.all([
    getAllArticles(),
    getAllOpportunities(),
  ]);

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/`,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${SITE_URL}/news`,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/opportunities`,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/guides`,
      changeFrequency: "weekly",
      priority: 0.85,
    },
    {
      url: `${SITE_URL}/discover`,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/about`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${SITE_URL}/contact`,
      changeFrequency: "monthly",
      priority: 0.5,
    },
  ];

  const articleRoutes: MetadataRoute.Sitemap = articles.map((article) => {
    const isoDate = toIsoDateString(article.publishedAt);
    return {
      url: `${SITE_URL}/articles/${article.slug}`,
      lastModified: isoDate ? new Date(`${isoDate}T00:00:00Z`) : undefined,
      changeFrequency: article.contentType === "guide" ? "monthly" : "weekly",
      priority: article.placements.includes("hero") ? 0.9 : 0.8,
    };
  });

  const opportunityRoutes: MetadataRoute.Sitemap = opportunities.map((item) => ({
    url: `${SITE_URL}/opportunities/${item.slug}`,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  return [...staticRoutes, ...articleRoutes, ...opportunityRoutes];
}
