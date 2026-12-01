import { apiError, apiSuccess } from "@/lib/api-response";
import { getAllArticles } from "@/services/articles.service";
import type { ContentPlacement, ContentType } from "@/types/domain";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const data = await getAllArticles({
      contentType: (searchParams.get("type") as ContentType) || undefined,
      categorySlug: searchParams.get("category") || undefined,
      topic: searchParams.get("topic") || undefined,
      region: searchParams.get("region") || undefined,
      placement:
        (searchParams.get("placement") as ContentPlacement) || undefined,
      query: searchParams.get("q") || undefined,
      page: Number(searchParams.get("page")) || 1,
      pageSize: Number(searchParams.get("pageSize")) || 24,
    });
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}
