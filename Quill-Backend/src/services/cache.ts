import { revalidatePath, revalidateTag } from "next/cache";

export const CACHE_TAGS = {
  articles: "quill-articles",
  opportunities: "quill-opportunities",
  taxonomy: "quill-taxonomy",
  settings: "quill-settings",
} as const;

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

  const frontendWebhook = process.env.FRONTEND_REVALIDATE_URL?.trim();
  const secret = process.env.REVALIDATE_SECRET?.trim();
  if (frontendWebhook && secret) {
    void fetch(frontendWebhook, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({ paths }),
    }).catch(() => {
      // Non-blocking notification to decoupled frontend
    });
  }
}
