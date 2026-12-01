import { apiError, apiSuccess } from "@/lib/api-response";
import { getAllOpportunities } from "@/services/opportunities.service";
import type {
  FundingType,
  OpportunityType,
  WorkMode,
} from "@/types/domain";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const availabilityParam = searchParams.get("availability");
    const data = await getAllOpportunities({
      opportunityType:
        (searchParams.get("type") as OpportunityType) || undefined,
      region: searchParams.get("region") || undefined,
      fundingType:
        (searchParams.get("fundingType") as FundingType) || undefined,
      workMode: (searchParams.get("workMode") as WorkMode) || undefined,
      availability:
        availabilityParam === "open" ||
        availabilityParam === "closing_soon" ||
        availabilityParam === "expired" ||
        availabilityParam === "all"
          ? availabilityParam
          : undefined,
      featured: searchParams.get("featured") === "true" ? true : undefined,
      query: searchParams.get("q") || undefined,
      sort: searchParams.get("sort") === "latest" ? "latest" : "deadline",
      page: Number(searchParams.get("page")) || 1,
      pageSize: Number(searchParams.get("pageSize")) || 24,
    });
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}
