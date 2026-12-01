import { apiError, apiSuccess } from "@/lib/api-response";
import { revalidatePublicContent } from "@/services/cache";
import { ContentServiceError } from "@/types/service";

export async function POST(request: Request) {
  try {
    const secret = process.env.REVALIDATE_SECRET;
    const authHeader = request.headers.get("authorization");
    if (!secret || authHeader !== `Bearer ${secret}`) {
      throw new ContentServiceError("UNAUTHORIZED", "Invalid revalidation token.");
    }

    const body = (await request.json().catch(() => ({}))) as {
      paths?: string[];
    };
    const paths = Array.isArray(body.paths)
      ? body.paths.filter((p) => typeof p === "string" && p.startsWith("/"))
      : [];

    revalidatePublicContent(paths);
    return apiSuccess({ revalidated: true, paths });
  } catch (err) {
    return apiError(err);
  }
}
