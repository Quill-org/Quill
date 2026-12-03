import { revalidatePath, revalidateTag } from "next/cache";
import { triggerFrontendRevalidationWebhook } from "../lib/external/revalidate-webhook.ts";

export const CACHE_TAGS = {
  articles: "quill-articles",
  opportunities: "quill-opportunities",
  taxonomy: "quill-taxonomy",
  settings: "quill-settings",
} as const;

export { triggerFrontendRevalidationWebhook };

export function revalidatePublicContent(paths: string[] = []) {
  try {
    revalidateTag(CACHE_TAGS.articles, "max");
    revalidateTag(CACHE_TAGS.opportunities, "max");
    revalidateTag(CACHE_TAGS.taxonomy, "max");
    revalidateTag(CACHE_TAGS.settings, "max");

    const basePaths = [
      "/",
      "/api/v1/homepage",
      "/api/v1/articles",
      "/api/v1/news",
      "/api/v1/guides",
      "/api/v1/discover",
      "/api/v1/opportunities",
      "/api/v1/taxonomy",
      "/api/v1/settings",
      ...paths,
    ];

    for (const p of new Set(basePaths)) {
      revalidatePath(p);
    }
  } catch {
    // Revalidation can be a no-op outside Next.js request lifecycle (e.g. CLI scripts)
  }

  void triggerFrontendRevalidationWebhook(paths);
}
