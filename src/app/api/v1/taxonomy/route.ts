import { apiError, apiSuccess } from "@/server/lib/api-response";
import { parseTaxonomyQuery } from "@/server/lib/validation/public-api";
import {
  getAuthors,
  getCategories,
  getTags,
} from "@/server/services/taxonomy.service";
import type { CategorySummary } from "@/server/types/domain";

function filterCategoriesByScope(
  items: CategorySummary[],
  sectionScope?: string
): CategorySummary[] {
  if (!sectionScope || sectionScope === "all") {
    return items;
  }
  return items.filter(
    (category) =>
      category.sectionScope === sectionScope || category.sectionScope === "all"
  );
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const { kind, sectionScope, limit } = parseTaxonomyQuery(searchParams);

    if (kind === "categories") {
      const categories = filterCategoriesByScope(
        await getCategories(),
        sectionScope
      ).slice(0, limit);
      return apiSuccess(categories);
    }

    if (kind === "tags") {
      const tags = (await getTags()).slice(0, limit);
      return apiSuccess(tags);
    }

    if (kind === "authors") {
      const authors = (await getAuthors()).slice(0, limit);
      return apiSuccess(authors);
    }

    const [categories, tags, authors] = await Promise.all([
      getCategories(),
      getTags(),
      getAuthors(),
    ]);

    return apiSuccess({
      categories: filterCategoriesByScope(categories, sectionScope).slice(
        0,
        limit
      ),
      tags: tags.slice(0, limit),
      authors: authors.slice(0, limit),
    });
  } catch (err) {
    return apiError(err);
  }
}
