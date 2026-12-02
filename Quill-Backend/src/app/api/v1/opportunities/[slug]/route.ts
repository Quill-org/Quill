import { apiError, apiSuccess } from "@/lib/api-response";
import { serializePublicOpportunity } from "@/lib/public-serializers";
import { parseDetailQuery, parseSlugParam } from "@/lib/validation/public-api";
import {
  getOpportunityBySlug,
  getRelatedOpportunities,
} from "@/services/opportunities.service";
import { ContentServiceError } from "@/types/service";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug: rawSlug } = await context.params;
    const slug = parseSlugParam(rawSlug, "Opportunity");
    const { searchParams } = new URL(request.url);
    const { includeRelated } = parseDetailQuery(searchParams);

    const opp = await getOpportunityBySlug(slug);
    if (!opp) {
      throw new ContentServiceError("NOT_FOUND", "Opportunity not found.");
    }

    const publicOpportunity = serializePublicOpportunity(opp);
    if (includeRelated) {
      const related = await getRelatedOpportunities(opp, 3);
      return apiSuccess({
        opportunity: publicOpportunity,
        related: related.map(serializePublicOpportunity),
      });
    }

    return apiSuccess(publicOpportunity);
  } catch (err) {
    return apiError(err);
  }
}
