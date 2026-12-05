import { apiError } from "@/server/lib/api-response";
import { handlePublicArticleCollection } from "@/server/lib/public-content-route";

export async function GET(request: Request) {
  try {
    return await handlePublicArticleCollection(request, "discover");
  } catch (err) {
    return apiError(err);
  }
}
