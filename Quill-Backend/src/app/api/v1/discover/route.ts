import { apiError, apiSuccess } from "@/lib/api-response";
import { getArticlesByType } from "@/services/articles.service";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const data = await getArticlesByType("discover", {
      categorySlug: searchParams.get("category") || undefined,
      topic: searchParams.get("topic") || undefined,
      region: searchParams.get("region") || undefined,
      query: searchParams.get("q") || undefined,
      page: Number(searchParams.get("page")) || 1,
      pageSize: Number(searchParams.get("pageSize")) || 24,
    });
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}
