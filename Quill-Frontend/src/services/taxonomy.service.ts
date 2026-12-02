import { cache } from "react";
import type { Category, Tag } from "@/types/content";
import type {
  TaxonomyData,
  TaxonomyQueryParams,
  TaxonomySectionScope,
} from "@/types/service";
import { getContentProvider } from "./providers";

export const getCategories = cache(
  async (sectionScope?: TaxonomySectionScope): Promise<Category[]> => {
    return getContentProvider().getCategories(sectionScope);
  }
);

export const getTags = cache(async (): Promise<Tag[]> => {
  return getContentProvider().getTags();
});

export const getTaxonomy = cache(
  async (params?: Omit<TaxonomyQueryParams, "kind">): Promise<TaxonomyData> => {
    return getContentProvider().getTaxonomy(params);
  }
);
