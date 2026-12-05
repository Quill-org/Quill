import { cache } from "react";
import type {
  Opportunity,
  OpportunityQueryParams,
  OpportunityStatus,
  OpportunityType,
} from "@/server/types/domain";
import { getContentProvider } from "./providers";

export const getAllOpportunities = cache(
  async (params: OpportunityQueryParams = {}) => {
    return getContentProvider().listOpportunities(params);
  }
);

export const getOpenOpportunities = cache(
  async (params: Omit<OpportunityQueryParams, "availability"> = {}) => {
    return getContentProvider().listOpportunities({
      ...params,
      availability: "open",
    });
  }
);

export const getClosingSoonOpportunities = cache(async (pageSize = 4) => {
  return getContentProvider().listOpportunities({
    availability: "closing_soon",
    pageSize,
  });
});

export const getOpportunitiesByType = cache(
  async (
    opportunityType: OpportunityType,
    params: Omit<OpportunityQueryParams, "opportunityType"> = {}
  ) => {
    return getContentProvider().listOpportunities({
      ...params,
      opportunityType,
    });
  }
);

export const getOpportunitiesByStatus = cache(
  async (
    status: OpportunityStatus,
    params: Omit<OpportunityQueryParams, "status"> = {}
  ) => {
    return getContentProvider().listOpportunities({
      ...params,
      status,
    });
  }
);

export const getOpportunityBySlug = cache(async (slug: string) => {
  return getContentProvider().getOpportunityBySlug(slug);
});

export const getRelatedOpportunities = cache(
  async (opportunity: Opportunity, limit = 3) => {
    return getContentProvider().getRelatedOpportunities(opportunity, limit);
  }
);
