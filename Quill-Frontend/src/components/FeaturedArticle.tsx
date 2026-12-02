import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { toIsoDateString } from "@/lib/date";
import { Article } from "@/types/content";
import { ContentEngagementActions } from "./engagement/ContentEngagementActions";

interface FeaturedArticleProps {
  article: Article | null;
}

export function FeaturedArticle({ article }: FeaturedArticleProps) {
  if (!article) return null;

  return (
    <section
      aria-labelledby="featured-headline"
      className="border-b border-[#E5E7EB] pb-12 sm:pb-16"
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12 items-start">
        <div className="lg:col-span-5 flex flex-col justify-between order-2 lg:order-1">
          <div>
            <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
              <span>Featured Story</span>
              <span className="text-[#E5E7EB]">/</span>
              <span className="text-[#6B7280]">{article.category}</span>
            </div>

            <h1
              id="featured-headline"
              className="mt-4 font-serif text-[32px] sm:text-[40px] lg:text-[44px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]"
            >
              <Link
                href={`/articles/${article.slug}`}
                className="hover:text-[#2563EB] transition-colors"
              >
                {article.title}
              </Link>
            </h1>

            <p className="mt-4 text-[16px] sm:text-[17px] leading-[1.65] text-[#6B7280]">
              {article.excerpt}
            </p>
          </div>

          <div className="mt-7 pt-5 border-t border-[#E5E7EB]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#6B7280]">
              <span className="font-medium text-[#111827]">
                {article.author.name}
              </span>
              <span aria-hidden="true">&middot;</span>
              <time dateTime={toIsoDateString(article.publishedAt)}>
                {article.publishedAt}
              </time>
              <span aria-hidden="true">&middot;</span>
              <span>{article.readingTime}</span>
            </div>

            <div className="mt-5">
              <Link
                href={`/articles/${article.slug}`}
                className="group inline-flex items-center gap-2 border border-[#111827] bg-[#FFFFFF] px-4 py-2.5 text-[13px] font-medium text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors"
              >
                <span>Read article</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <ContentEngagementActions
                target={{
                  contentType: article.engagementType ?? article.contentType,
                  contentId: article.id ?? article.slug,
                  slug: article.slug,
                  title: article.title,
                  summary: article.excerpt,
                  category: article.category,
                  region: article.region ?? null,
                }}
                variant="compact"
              />
            </div>
          </div>
        </div>

        {article.image && (
          <div className="lg:col-span-7 order-1 lg:order-2">
            <Link
              href={`/articles/${article.slug}`}
              className="block overflow-hidden border border-[#E5E7EB] bg-[#FFFFFF]"
            >
              <div className="relative aspect-[16/10] w-full">
                <Image
                  src={article.image}
                  alt={article.imageAlt || article.title}
                  fill
                  priority
                  sizes="(max-width: 1024px) 100vw, 58vw"
                  className="object-cover transition-transform duration-500 hover:scale-[1.015]"
                />
              </div>
            </Link>
            {(article.imageCaption || article.imageCredit) && (
              <p className="mt-2.5 text-[12px] leading-relaxed text-[#6B7280]">
                {article.imageCaption}
                {article.imageCaption && article.imageCredit ? " " : ""}
                {article.imageCredit && <span>({article.imageCredit})</span>}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
