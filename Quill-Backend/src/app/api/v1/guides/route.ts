import { apiError, apiSuccess } from "@/lib/api-response";
import { getAllGuides } from "@/services/guides.service";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const data = await getAllGuides({
      categorySlug: searchParams.get("category") || undefined,
      query: searchParams.get("q") || undefined,
      page: Number(searchParams.get("page")) || 1,
      pageSize: Number(searchParams.get("pageSize")) || 24,
    });
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}
