import { Article, NewsRegion } from "@/types/content";
import { NewsQueryParams } from "@/types/service";
import { getContentProvider } from "./providers";

export async function getNewsArticles(
  params?: NewsQueryParams
): Promise<Article[]> {
  return getContentProvider().getNews(params);
}

export async function getNewsByRegion(region: NewsRegion): Promise<Article[]> {
  return getContentProvider().getNews({ region });
}
