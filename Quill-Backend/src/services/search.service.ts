import type { SearchQueryParams } from "@/types/domain";
import { getContentProvider } from "./providers";

export async function searchContent(params: SearchQueryParams) {
  return getContentProvider().searchContent(params);
}
