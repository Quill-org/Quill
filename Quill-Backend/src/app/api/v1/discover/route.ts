import { apiError } from "@/lib/api-response";
import { handlePublicArticleCollection } from "@/lib/public-content-route";

export async function GET(request: Request) {
  try {
    return await handlePublicArticleCollection(request, "discover");
  } catch (err) {
    return apiError(err);
  }
}
