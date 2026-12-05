import { Suspense } from "react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ArticleCard } from "@/components/ArticleCard";
import {
  ArticleQuoteLayer,
  QuoteTriggerButton,
} from "@/components/ArticleQuoteLayer";
import { ArticleErrorState } from "@/components/ArticleErrorState";
import { LoadingState } from "@/components/AsyncFeedback";
import { ContentEngagementActions } from "@/components/engagement/ContentEngagementActions";
import { ReportContentSection } from "@/components/engagement/ReportContentSection";
import { JsonLd } from "@/components/JsonLd";
import { MarkdownArticle } from "@/components/MarkdownArticle";
import { toSafeArticleErrorMessage } from "@/lib/api";
import { toIsoDateString } from "@/lib/date";
import { getQuillDataSource } from "@/lib/env";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { runServiceResult } from "@/services";
import {
  getServerAllArticles as getAllArticles,
  getServerArticleDetail as getArticleDetail,
  shouldUseDirectDatabaseReads,
} from "@/server/services/public-read.service";

export const dynamic = "force-dynamic";
export const dynamicParams = true;

interface ArticlePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  if (getQuillDataSource() === "api" || shouldUseDirectDatabaseReads()) {
    return [];
  }
  const articles = await getAllArticles();
  return articles.map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({
  params,
}: ArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await runServiceResult(() => getArticleDetail(slug));

  if (!result.ok) {
    return { title: "Article" };
  }

  const detail = result.data;
  if (!detail) return { title: "Article Not Found" };

  const { article } = detail;
  const publishedTime = toIsoDateString(article.publishedAt);
  const articlePath = `/articles/${article.slug}`;

  return {
    title: article.title,
    description: article.excerpt,
    alternates: {
      canonical: articlePath,
    },
    openGraph: {
      type: "article",
      siteName: SITE_NAME,
      title: article.title,
      description: article.excerpt,
      url: articlePath,
      publishedTime,
      authors: [article.author.name],
      section: article.category,
      tags: article.topics,
      images: article.image
        ? [
            {
              url: article.image,
              alt: article.imageAlt || article.title,
            },
          ]
        : undefined,
    },
    twitter: {
      card: article.image ? "summary_large_image" : "summary",
      title: article.title,
      description: article.excerpt,
      images: article.image ? [article.image] : undefined,
    },
  };
}

async function ArticleDetailContent({ slug }: { slug: string }) {
  const result = await runServiceResult(() => getArticleDetail(slug));

  if (!result.ok) {
    return (
      <div className="mx-auto max-w-3xl">
        <ArticleErrorState
          message={toSafeArticleErrorMessage(result.error)}
        />
      </div>
    );
  }

  if (!result.data) {
    notFound();
  }

  const { article, related: relatedArticles } = result.data;

  const backHref =
    article.contentType === "news"
      ? "/news"
      : article.contentType === "guide"
      ? "/guides"
      : "/";
  const backLabel =
    article.contentType === "news"
      ? "Back to News"
      : article.contentType === "guide"
      ? "Back to Guides"
      : "Back to Home";

  const publishedIso = toIsoDateString(article.publishedAt);
  const articleUrl = `${SITE_URL}/articles/${article.slug}`;
  const absoluteImageUrl = article.image
    ? /^https?:\/\//i.test(article.image)
      ? article.image
      : `${SITE_URL}${article.image}`
    : undefined;

  const articleStructuredData: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": article.contentType === "news" ? "NewsArticle" : "Article",
    headline: article.title,
    description: article.excerpt,
    ...(publishedIso ? { datePublished: publishedIso } : {}),
    author: {
      "@type":
        article.author.name === "Quill Editorial Desk"
          ? "Organization"
          : "Person",
      name: article.author.name,
    },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/icon.svg`,
      },
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": articleUrl,
    },
    articleSection: article.category,
    keywords: article.topics.join(", "),
    ...(absoluteImageUrl ? { image: [absoluteImageUrl] } : {}),
  };

  const hasLegacyBody =
    article.body.length > 0 || (article.sections && article.sections.length > 0);

  return (
    <article>
      <JsonLd data={articleStructuredData} />
      <ArticleQuoteLayer
        articleTitle={article.title}
        articleSlug={article.slug}
        authorName={article.author.name || "Quill Editorial Desk"}
        authorRole={article.author.role}
        timestampLabel={
          publishedIso
            ? `Published ${article.publishedAt}`
            : article.publishedAt
        }
        defaultQuote={article.excerpt}
        className="mx-auto max-w-3xl"
      >
        <div data-quote-ignore="true">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#6B7280] hover:text-[#2563EB] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{backLabel}</span>
          </Link>
        </div>

        <header className="mt-6 border-b border-[#E5E7EB] pb-7">
          {article.series && (
            <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.12em] text-[#6B7280]">
              {article.series}
            </p>
          )}
          <div
            data-quote-ignore="true"
            className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em]"
          >
            {article.editorialFormat && (
              <>
                <span className="text-[#111827]">
                  {article.editorialFormat}
                </span>
                <span className="text-[#E5E7EB]">/</span>
              </>
            )}
            <span className="text-[#2563EB]">{article.category}</span>
            {article.region && (
              <>
                <span className="text-[#E5E7EB]">/</span>
                <span className="text-[#6B7280]">{article.region}</span>
              </>
            )}
          </div>

          <h1 className="mt-3 font-serif text-[32px] sm:text-[42px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.14]">
            {article.title}
          </h1>

          <p className="mt-4 text-[17px] sm:text-[18px] leading-[1.6] text-[#6B7280]">
            {article.excerpt}
          </p>

          <div
            data-quote-ignore="true"
            className="mt-6 flex flex-wrap items-center justify-between gap-4 pt-5 border-t border-[#E5E7EB]"
          >
            <div>
              <p className="text-[14px] font-medium text-[#111827]">
                {article.author.name}
              </p>
              <p className="text-[12px] text-[#6B7280]">{article.author.role}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-[13px] text-[#6B7280]">
              <time dateTime={toIsoDateString(article.publishedAt)}>
                {article.publishedAt}
              </time>
              <span aria-hidden="true">&middot;</span>
              <span>{article.readingTime}</span>
              <QuoteTriggerButton fallbackText={article.excerpt} />
            </div>
          </div>

          <div data-quote-ignore="true">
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
              variant="detail"
            />
          </div>
        </header>

        {article.image && (
          <figure className="mt-8">
            <div className="relative aspect-[16/10] w-full overflow-hidden border border-[#E5E7EB] bg-[#FFFFFF]">
              <Image
                src={article.image}
                alt={article.imageAlt || article.title}
                fill
                priority
                sizes="(max-width: 768px) 100vw, 768px"
                className="object-cover"
              />
            </div>
            {(article.imageCaption || article.imageCredit) && (
              <figcaption className="mt-2.5 text-[12px] text-[#6B7280] leading-relaxed">
                {article.imageCaption}
                {article.imageCaption && article.imageCredit ? " " : ""}
                {article.imageCredit && (
                  <span className="text-[#6B7280]">
                    ({article.imageCredit})
                  </span>
                )}
              </figcaption>
            )}
          </figure>
        )}

        {article.keyTakeaways && article.keyTakeaways.length > 0 && (
          <aside className="mt-8 border border-[#E5E7EB] bg-[#FFFFFF] p-5 sm:p-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
              Key Points
            </p>
            <ul className="mt-3 space-y-2.5 text-[14px] sm:text-[15px] leading-relaxed text-[#111827]">
              {article.keyTakeaways.map((point) => (
                <li key={point} className="flex gap-3">
                  <span className="text-[#2563EB] font-semibold">&mdash;</span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </aside>
        )}

        <div className="mt-8">
          {article.bodyMarkdown ? (
            <MarkdownArticle markdown={article.bodyMarkdown} />
          ) : hasLegacyBody ? (
            <div className="space-y-6 text-[17px] leading-[1.78] text-[#111827]">
              {article.body.map((paragraph, idx) => (
                <p key={idx}>{paragraph}</p>
              ))}

              {article.sections?.map((section) => (
                <section key={section.heading} className="pt-4 space-y-5">
                  <h2 className="font-serif text-[25px] sm:text-[28px] font-medium tracking-[-0.02em] text-[#111827] leading-[1.24]">
                    {section.heading}
                  </h2>
                  {section.paragraphs.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}
                </section>
              ))}
            </div>
          ) : (
            <p className="text-[16px] text-[#6B7280]">
              The full text for this article is currently unavailable.
            </p>
          )}
        </div>

        {article.sources && article.sources.length > 0 && (
          <section
            data-quote-ignore="true"
            aria-labelledby="article-sources-heading"
            className="mt-12 pt-8 border-t border-[#E5E7EB]"
          >
            <h2
              id="article-sources-heading"
              className="font-serif text-[24px] font-medium tracking-[-0.015em] text-[#111827]"
            >
              References &amp; Sources
            </h2>
            <p className="mt-2 text-[13px] leading-relaxed text-[#6B7280]">
              Sources below were compiled from institutional archives, primary
              filings, and research publications during drafting; final human
              editorial verification is recommended prior to formal publication.
            </p>
            <ol className="mt-5 divide-y divide-[#E5E7EB] border-y border-[#E5E7EB]">
              {article.sources.map((source) => (
                <li key={source.url} className="py-4">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em]">
                    <span className="text-[#2563EB]">
                      {source.sourceType === "primary"
                        ? "Primary Source"
                        : "Secondary Source"}
                    </span>
                    <span className="text-[#E5E7EB]">/</span>
                    <span className="text-[#6B7280]">{source.publisher}</span>
                    {source.publishedAt && (
                      <>
                        <span className="text-[#E5E7EB]">/</span>
                        <span className="text-[#6B7280]">
                          {source.publishedAt}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="mt-1.5 text-[15px] font-medium text-[#111827]">
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-[#2563EB] underline underline-offset-4 decoration-[#E5E7EB] hover:decoration-[#2563EB] transition-colors"
                    >
                      {source.title}
                    </a>
                    {source.author && (
                      <span className="font-normal text-[#6B7280]">
                        {" "}
                        — {source.author}
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-[13px] leading-relaxed text-[#6B7280]">
                    {source.supports}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        )}

        <div data-quote-ignore="true">
          <ReportContentSection
            contentType={article.engagementType ?? article.contentType}
            contentId={article.id ?? article.slug}
            contentTitle={article.title}
          />
        </div>
      </ArticleQuoteLayer>

      {relatedArticles.length > 0 && (
        <section className="mt-16 pt-10 border-t border-[#E5E7EB]">
          <h2 className="font-serif text-[26px] font-medium tracking-[-0.02em] text-[#111827]">
            Continue Reading
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-3">
            {relatedArticles.map((item) => (
              <ArticleCard key={item.slug} article={item} variant="dispatch" />
            ))}
          </div>
        </section>
      )}
    </article>
  );
}

export default async function ArticlePage({ params }: ArticlePageProps) {
  const { slug } = await params;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-12">
      <Suspense fallback={<LoadingState message="Loading article..." />}>
        <ArticleDetailContent slug={slug} />
      </Suspense>
    </div>
  );
}
