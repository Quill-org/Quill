import { apiSuccess } from "@/lib/api-response";
import {
  serializePublicArticle,
  serializePublicPaginated,
} from "@/lib/public-serializers";
import {
  parseArticlesQuery,
  parseDetailQuery,
  parseSlugParam,
} from "@/lib/validation/public-api";
import {
  getAllArticles,
  getArticleBySlug,
  getRelatedArticles,
} from "@/services/articles.service";
import type { ContentType } from "@/types/domain";
import { ContentServiceError } from "@/types/service";

const NOT_FOUND_MESSAGES: Record<ContentType, string> = {
  article: "Article not found.",
  news: "News story not found.",
  guide: "Guide not found.",
  discover: "Discover resource not found.",
};

const SLUG_LABELS: Record<ContentType, string> = {
  article: "Article",
  news: "News story",
  guide: "Guide",
  discover: "Discover resource",
};

export async function handlePublicArticleCollection(
  request: Request,
  fixedContentType?: ContentType
) {
  const { searchParams } = new URL(request.url);
  const query = parseArticlesQuery(
    searchParams,
    fixedContentType ? { fixedContentType } : undefined
  );
  const data = await getAllArticles(query);
  return apiSuccess(serializePublicPaginated(data, serializePublicArticle));
}

export async function handlePublicArticleDetail(
  request: Request,
  rawSlug: string,
  expectedType?: ContentType
) {
  const slug = parseSlugParam(
    rawSlug,
    expectedType ? SLUG_LABELS[expectedType] : "Article"
  );
  const { searchParams } = new URL(request.url);
  const { includeRelated } = parseDetailQuery(searchParams);

  const article = await getArticleBySlug(slug);
  if (!article || (expectedType && article.contentType !== expectedType)) {
    throw new ContentServiceError(
      "NOT_FOUND",
      expectedType ? NOT_FOUND_MESSAGES[expectedType] : "Article not found."
    );
  }

  const publicArticle = serializePublicArticle(article);
  if (includeRelated) {
    const related = await getRelatedArticles(article, 3);
    return apiSuccess({
      article: publicArticle,
      related: related.map(serializePublicArticle),
    });
  }

  return apiSuccess(publicArticle);
}
