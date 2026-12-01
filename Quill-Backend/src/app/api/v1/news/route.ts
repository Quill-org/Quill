import { apiError, apiSuccess } from "@/lib/api-response";
import { getNewsArticles } from "@/services/news.service";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const data = await getNewsArticles({
      categorySlug: searchParams.get("category") || undefined,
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
