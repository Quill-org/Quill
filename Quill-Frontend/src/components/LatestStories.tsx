import { Article } from "@/types/content";
import { ArticleCard } from "./ArticleCard";
import { SectionHeader } from "./SectionHeader";

interface LatestStoriesProps {
  stories: Article[];
}

export function LatestStories({ stories }: LatestStoriesProps) {
  if (stories.length === 0) return null;

  const [leadStory, ...secondaryStories] = stories;

  return (
    <section aria-labelledby="latest-stories-heading" className="pt-14 sm:pt-16">
      <SectionHeader
        headingId="latest-stories-heading"
        eyebrow="Editorial"
        title="Latest Stories"
        subtitle="Reporting and analysis across education, infrastructure, technology, and civic institutions."
        href="/discover"
        linkLabel="Explore all stories"
      />

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-10">
        <div className="lg:col-span-7">
          <ArticleCard article={leadStory} variant="lead" />
        </div>

        <div className="lg:col-span-5 lg:border-l lg:border-[#E5E7EB] lg:pl-8">
          <div className="divide-y divide-[#E5E7EB] border-t border-[#E5E7EB] lg:border-t-0 pt-5 lg:pt-0">
            {secondaryStories.map((story) => (
              <ArticleCard
                key={story.slug}
                article={story}
                variant="horizontal"
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
