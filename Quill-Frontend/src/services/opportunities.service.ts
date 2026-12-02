import { cache } from "react";
import {
  Opportunity,
  OpportunityStatus,
  OpportunityType,
} from "@/types/content";
import { OpportunityQueryParams } from "@/types/service";
import { getContentProvider } from "./providers";

export async function getAllOpportunities(
  params?: OpportunityQueryParams
): Promise<Opportunity[]> {
  return getContentProvider().getOpportunities({
    includeClosed: true,
    ...params,
  });
}

export async function getOpenOpportunities(): Promise<Opportunity[]> {
  return getContentProvider().getOpportunities({ includeClosed: false });
}

export async function getOpportunitiesByType(
  type: OpportunityType
): Promise<Opportunity[]> {
  return getContentProvider().getOpportunities({ type });
}

export async function getOpportunitiesByStatus(
  status: OpportunityStatus
): Promise<Opportunity[]> {
  return getContentProvider().getOpportunities({ status });
}

export const getOpportunityBySlug = cache(
  async (slug: string): Promise<Opportunity | null> => {
    return getContentProvider().getOpportunityBySlug(slug);
  }
);
