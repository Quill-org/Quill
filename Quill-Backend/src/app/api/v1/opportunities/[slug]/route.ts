import { apiError, apiSuccess } from "@/lib/api-response";
import { getOpportunityBySlug } from "@/services/opportunities.service";
import { ContentServiceError } from "@/types/service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const opp = await getOpportunityBySlug(slug);
    if (!opp) {
      throw new ContentServiceError("NOT_FOUND", "Opportunity not found.");
    }
    return apiSuccess(opp);
  } catch (err) {
    return apiError(err);
  }
}
