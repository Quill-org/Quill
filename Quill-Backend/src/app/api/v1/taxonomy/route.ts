import { apiError, apiSuccess } from "@/lib/api-response";
import {
  getAuthors,
  getCategories,
  getTags,
} from "@/services/taxonomy.service";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const kind = searchParams.get("kind");

    if (kind === "categories") return apiSuccess(await getCategories());
    if (kind === "tags") return apiSuccess(await getTags());
    if (kind === "authors") return apiSuccess(await getAuthors());

    const [categories, tags, authors] = await Promise.all([
      getCategories(),
      getTags(),
      getAuthors(),
    ]);
    return apiSuccess({ categories, tags, authors });
  } catch (err) {
    return apiError(err);
  }
}
