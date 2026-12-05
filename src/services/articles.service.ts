import { cache } from "react";
import { Article, ContentPlacement, ContentType } from "@/types/content";
import { ArticleDetailData, ArticleQueryParams } from "@/types/service";
import { ContentServiceError } from "./errors";
import { getContentProvider } from "./providers";

export async function getAllArticles(
  params?: ArticleQueryParams
): Promise<Article[]> {
  return getContentProvider().getArticles(params);
}

export async function getArticleBySlug(
  slug: string
): Promise<Article | null> {
  return getContentProvider().getArticleBySlug(slug);
}

export const getArticleDetail = cache(
  async (slug: string): Promise<ArticleDetailData | null> => {
    return getContentProvider().getArticleWithRelated(slug);
  }
);

export async function getFeaturedArticle(): Promise<Article> {
  const featured = await getContentProvider().getFeaturedArticle();
  if (!featured) {
    throw new ContentServiceError(
      "FEATURED_ARTICLE_NOT_FOUND",
      "No featured article is available."
    );
  }
  return featured;
}

export async function getArticlesByPlacement(
  placement: ContentPlacement
): Promise<Article[]> {
  return getContentProvider().getArticles({ placement });
}

export async function getArticlesByType(
  contentType: ContentType
): Promise<Article[]> {
  return getContentProvider().getArticles({ contentType });
}

export async function getLatestStories(): Promise<Article[]> {
  return getContentProvider().getArticles({ placement: "latest" });
}

export async function getRelatedArticles(
  article: Article,
  limit = 3
): Promise<Article[]> {
  return getContentProvider().getRelatedArticles(article, limit);
}
