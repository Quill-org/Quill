import { apiError, apiSuccess } from "@/lib/api-response";
import { getArticleBySlug, getRelatedArticles } from "@/services/articles.service";
import { ContentServiceError } from "@/types/service";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const article = await getArticleBySlug(slug);
    if (!article || article.contentType !== "discover") {
      throw new ContentServiceError("NOT_FOUND", "Discover resource not found.");
    }

    const { searchParams } = new URL(request.url);
    const includeRelated = searchParams.get("includeRelated");
    if (includeRelated === "1" || includeRelated === "true") {
      const related = await getRelatedArticles(article, 3);
      return apiSuccess({ article, related });
    }

    return apiSuccess(article);
  } catch (err) {
    return apiError(err);
  }
}
