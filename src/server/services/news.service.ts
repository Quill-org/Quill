import { cache } from "react";
import type { ArticleQueryParams } from "@/server/types/domain";
import { getContentProvider } from "./providers";

export const getNewsArticles = cache(
  async (params: Omit<ArticleQueryParams, "contentType"> = {}) => {
    return getContentProvider().listArticles({
      ...params,
      contentType: "news",
    });
  }
);

export const getNewsByRegion = cache(async (region: string, pageSize = 12) => {
  return getContentProvider().listArticles({
    contentType: "news",
    region,
    pageSize,
  });
});
