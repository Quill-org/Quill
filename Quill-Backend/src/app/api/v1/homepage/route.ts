import { apiError, apiSuccess } from "@/lib/api-response";
import { composeHomepagePayload } from "@/lib/public-serializers";
import {
  getArticlesByPlacement,
  getFeaturedArticle,
} from "@/services/articles.service";
import { getNewsArticles } from "@/services/news.service";
import {
  getAllOpportunities,
  getClosingSoonOpportunities,
} from "@/services/opportunities.service";
import { getCategories, getSiteSettings } from "@/services/taxonomy.service";

export async function GET() {
  try {
    const [
      settings,
      featuredArticle,
      newsRes,
      featuredGuides,
      trendingArticles,
      closingSoonRes,
      featuredOppsRes,
      categories,
    ] = await Promise.all([
      getSiteSettings(),
      getFeaturedArticle(),
      getNewsArticles({ pageSize: 6 }),
      getArticlesByPlacement("homepage_guides", 4),
      getArticlesByPlacement("trending", 6),
      getClosingSoonOpportunities(6),
      getAllOpportunities({ featured: true, availability: "open", pageSize: 12 }),
      getCategories(),
    ]);

    return apiSuccess(
      composeHomepagePayload({
        settings,
        featuredArticle,
        latestNews: newsRes.items,
        featuredGuides,
        trendingArticles,
        closingSoonOpportunities: closingSoonRes.items,
        featuredOpportunities: featuredOppsRes.items,
        categories,
      })
    );
  } catch (err) {
    return apiError(err);
  }
}
