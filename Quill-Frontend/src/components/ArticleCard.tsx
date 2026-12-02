import Image from "next/image";
import Link from "next/link";
import { toIsoDateString } from "@/lib/date";
import { Article } from "@/types/content";
import type { EngagementTargetMeta } from "@/types/engagement";
import { ContentEngagementActions } from "./engagement/ContentEngagementActions";

function toArticleTargetMeta(article: Article): EngagementTargetMeta {
  return {
    contentType: article.engagementType ?? article.contentType,
    contentId: article.id ?? article.slug,
    slug: article.slug,
    title: article.title,
    summary: article.excerpt,
    category: article.category,
    region: article.region ?? null,
  };
}

interface ArticleCardProps {
  article: Article;
  variant?: "lead" | "horizontal" | "editorial" | "dispatch";
}

export function ArticleCard({
  article,
  variant = "editorial",
}: ArticleCardProps) {
  const targetMeta = toArticleTargetMeta(article);

  if (variant === "lead") {
    return (
      <article className="group flex flex-col">
        {article.image && (
          <Link
            href={`/articles/${article.slug}`}
            className="block overflow-hidden border border-[#E5E7EB] bg-[#FFFFFF]"
          >
            <div className="relative aspect-[16/10] w-full">
              <Image
                src={article.image}
                alt={article.imageAlt || article.title}
                fill
                sizes="(max-width: 1024px) 100vw, 55vw"
                className="object-cover transition-transform duration-500 group-hover:scale-[1.015]"
              />
            </div>
          </Link>
        )}

        <div className="mt-4">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.13em]">
            <span className="text-[#2563EB]">{article.category}</span>
            {article.region && (
              <>
                <span className="text-[#E5E7EB]">/</span>
                <span className="text-[#6B7280]">{article.region}</span>
              </>
            )}
          </div>

          <h3 className="mt-2 font-serif text-[25px] sm:text-[28px] font-medium tracking-[-0.02em] text-[#111827] leading-[1.2]">
            <Link
              href={`/articles/${article.slug}`}
              className="hover:text-[#2563EB] transition-colors"
            >
              {article.title}
            </Link>
          </h3>

          <p className="mt-2.5 text-[15px] leading-[1.65] text-[#6B7280]">
            {article.excerpt}
          </p>

          <div className="mt-4 flex items-center gap-2.5 text-[12px] text-[#6B7280]">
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
          <ContentEngagementActions target={targetMeta} variant="compact" />
        </div>
      </article>
    );
  }

  if (variant === "horizontal") {
    return (
      <article className="group grid grid-cols-12 gap-4 py-5 first:pt-0 last:pb-0">
        <div className="col-span-8 flex flex-col justify-between">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#2563EB]">
              {article.category}
            </span>
            <h3 className="mt-1.5 font-serif text-[19px] sm:text-[20px] font-medium tracking-[-0.015em] text-[#111827] leading-[1.26]">
              <Link
                href={`/articles/${article.slug}`}
                className="hover:text-[#2563EB] transition-colors"
              >
                {article.title}
              </Link>
            </h3>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#6B7280]">
            <time dateTime={toIsoDateString(article.publishedAt)}>
              {article.publishedAt}
            </time>
            <span aria-hidden="true">&middot;</span>
            <span>{article.readingTime}</span>
          </div>
        </div>

        {article.image && (
          <Link
            href={`/articles/${article.slug}`}
            className="col-span-4 block overflow-hidden border border-[#E5E7EB] bg-[#FFFFFF] self-start"
          >
            <div className="relative aspect-[4/3] w-full">
              <Image
                src={article.image}
                alt={article.imageAlt || article.title}
                fill
                sizes="(max-width: 768px) 32vw, 180px"
                className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
              />
            </div>
          </Link>
        )}
      </article>
    );
  }

  if (variant === "dispatch") {
    return (
      <article className="group flex flex-col justify-between pt-5 lg:pt-0">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.13em]">
            {article.region && (
              <span className="text-[#111827]">{article.region}</span>
            )}
            {article.region && <span className="text-[#E5E7EB]">/</span>}
            <span className="text-[#2563EB]">{article.category}</span>
          </div>

          <h3 className="mt-2 font-serif text-[20px] font-medium tracking-[-0.015em] text-[#111827] leading-[1.28]">
            <Link
              href={`/articles/${article.slug}`}
              className="hover:text-[#2563EB] transition-colors"
            >
              {article.title}
            </Link>
          </h3>

          <p className="mt-2 text-[14px] leading-[1.6] text-[#6B7280]">
            {article.excerpt}
          </p>
        </div>

        <div className="mt-4 flex items-center gap-2 text-[12px] text-[#6B7280]">
          <time dateTime={toIsoDateString(article.publishedAt)}>
            {article.publishedAt}
          </time>
          <span aria-hidden="true">&middot;</span>
          <span>{article.readingTime}</span>
        </div>
        <ContentEngagementActions target={targetMeta} variant="compact" />
      </article>
    );
  }

  return (
    <article className="group flex flex-col">
      {article.image && (
        <Link
          href={`/articles/${article.slug}`}
          className="block overflow-hidden border border-[#E5E7EB] bg-[#FFFFFF]"
        >
          <div className="relative aspect-[16/10] w-full">
            <Image
              src={article.image}
              alt={article.imageAlt || article.title}
              fill
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 560px"
              className="object-cover transition-transform duration-500 group-hover:scale-[1.015]"
            />
          </div>
        </Link>
      )}

      <div className="mt-4">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.13em]">
          {article.region && (
            <span className="text-[#111827]">{article.region}</span>
          )}
          {article.region && <span className="text-[#E5E7EB]">/</span>}
          <span className="text-[#2563EB]">{article.category}</span>
        </div>

        <h3 className="mt-2 font-serif text-[22px] sm:text-[24px] font-medium tracking-[-0.02em] text-[#111827] leading-[1.24]">
          <Link
            href={`/articles/${article.slug}`}
            className="hover:text-[#2563EB] transition-colors"
          >
            {article.title}
          </Link>
        </h3>

        <p className="mt-2 text-[14px] sm:text-[15px] leading-[1.6] text-[#6B7280]">
          {article.excerpt}
        </p>

        <div className="mt-3 flex items-center gap-2 text-[12px] text-[#6B7280]">
          <time dateTime={toIsoDateString(article.publishedAt)}>
            {article.publishedAt}
          </time>
          <span aria-hidden="true">&middot;</span>
          <span>{article.readingTime}</span>
        </div>
        <ContentEngagementActions target={targetMeta} variant="compact" />
      </div>
    </article>
  );
}
