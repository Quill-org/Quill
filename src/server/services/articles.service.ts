import { cache } from "react";
import type {
  Article,
  ArticleQueryParams,
  ContentPlacement,
  ContentType,
} from "@/server/types/domain";
import { getContentProvider } from "./providers";

export const getAllArticles = cache(async (params: ArticleQueryParams = {}) => {
  return getContentProvider().listArticles(params);
});

export const getArticleBySlug = cache(async (slug: string) => {
  return getContentProvider().getArticleBySlug(slug);
});

export const getFeaturedArticle = cache(async () => {
  return getContentProvider().getFeaturedArticle();
});

export const getArticlesByPlacement = cache(
  async (placement: ContentPlacement, pageSize = 6) => {
    const res = await getContentProvider().listArticles({
      placement,
      pageSize,
    });
    return res.items;
  }
);

export const getArticlesByType = cache(
  async (contentType: ContentType, params: Omit<ArticleQueryParams, "contentType"> = {}) => {
    return getContentProvider().listArticles({ ...params, contentType });
  }
);

export const getLatestStories = cache(async (pageSize = 6) => {
  const res = await getContentProvider().listArticles({ pageSize });
  return res.items;
});

export const getRelatedArticles = cache(
  async (article: Article, limit = 3) => {
    return getContentProvider().getRelatedArticles(article, limit);
  }
);
