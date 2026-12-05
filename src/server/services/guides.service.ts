import { cache } from "react";
import type { ArticleQueryParams } from "@/server/types/domain";
import { getContentProvider } from "./providers";

export const getAllGuides = cache(
  async (params: Omit<ArticleQueryParams, "contentType"> = {}) => {
    return getContentProvider().listArticles({
      ...params,
      contentType: "guide",
    });
  }
);

export const getGuideBySlug = cache(async (slug: string) => {
  const article = await getContentProvider().getArticleBySlug(slug);
  if (!article || article.contentType !== "guide") return null;
  return article;
});
