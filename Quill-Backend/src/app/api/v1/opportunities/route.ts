import { apiError, apiSuccess } from "@/lib/api-response";
import {
  serializePublicOpportunity,
  serializePublicPaginated,
} from "@/lib/public-serializers";
import { parseOpportunitiesQuery } from "@/lib/validation/public-api";
import { getAllOpportunities } from "@/services/opportunities.service";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const query = parseOpportunitiesQuery(searchParams);
    const data = await getAllOpportunities(query);
    return apiSuccess(serializePublicPaginated(data, serializePublicOpportunity));
  } catch (err) {
    return apiError(err);
  }
}
