import { Article } from "@/types/content";
import { getContentProvider } from "./providers";

export async function getAllGuides(limit?: number): Promise<Article[]> {
  return getContentProvider().getGuides(limit);
}

export async function getGuideBySlug(slug: string): Promise<Article | null> {
  const item = await getContentProvider().getArticleBySlug(slug);
  if (!item || item.contentType !== "guide") {
    return null;
  }
  return item;
}
