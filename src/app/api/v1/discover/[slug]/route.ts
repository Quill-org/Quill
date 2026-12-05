import { apiError } from "@/server/lib/api-response";
import { handlePublicArticleDetail } from "@/server/lib/public-content-route";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    return await handlePublicArticleDetail(request, slug, "discover");
  } catch (err) {
    return apiError(err);
  }
}
