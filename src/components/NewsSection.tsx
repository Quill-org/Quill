import { Article } from "@/types/content";
import { ArticleCard } from "./ArticleCard";
import { SectionHeader } from "./SectionHeader";

interface NewsSectionProps {
  articles: Article[];
}

export function NewsSection({ articles }: NewsSectionProps) {
  if (articles.length === 0) return null;

  const featuredNews = articles.filter((item) => Boolean(item.image)).slice(0, 2);
  const dispatchNews = articles.filter((item) => !item.image).slice(0, 3);

  return (
    <section aria-labelledby="news-heading" className="pt-16 sm:pt-20">
      <SectionHeader
        headingId="news-heading"
        eyebrow="Dispatches"
        title="News"
        subtitle="Nigerian and international developments across higher education, science, energy, and public policy."
        href="/news"
        linkLabel="Read all news"
      />

      {featuredNews.length > 0 && (
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:gap-10">
          {featuredNews.map((article) => (
            <ArticleCard
              key={article.slug}
              article={article}
              variant="editorial"
            />
          ))}
        </div>
      )}

      {dispatchNews.length > 0 && (
        <div className="mt-10 pt-8 border-t border-[#E5E7EB] grid grid-cols-1 gap-8 divide-y divide-[#E5E7EB] lg:grid-cols-3 lg:divide-y-0 lg:divide-x">
          {dispatchNews.map((article, idx) => (
            <div
              key={article.slug}
              className={
                idx === 0
                  ? "lg:pr-6"
                  : idx === dispatchNews.length - 1
                  ? "lg:pl-6"
                  : "lg:px-6"
              }
            >
              <ArticleCard article={article} variant="dispatch" />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
