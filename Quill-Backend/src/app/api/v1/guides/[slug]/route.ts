import { apiError, apiSuccess } from "@/lib/api-response";
import { getRelatedArticles } from "@/services/articles.service";
import { getGuideBySlug } from "@/services/guides.service";
import { ContentServiceError } from "@/types/service";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const guide = await getGuideBySlug(slug);
    if (!guide) {
      throw new ContentServiceError("NOT_FOUND", "Guide not found.");
    }

    const { searchParams } = new URL(request.url);
    const includeRelated = searchParams.get("includeRelated");
    if (includeRelated === "1" || includeRelated === "true") {
      const related = await getRelatedArticles(guide, 3);
      return apiSuccess({ article: guide, related });
    }

    return apiSuccess(guide);
  } catch (err) {
    return apiError(err);
  }
}
