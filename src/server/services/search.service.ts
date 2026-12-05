import type { SearchQueryParams } from "@/server/types/domain";
import { getContentProvider } from "./providers";

export async function searchContent(params: SearchQueryParams) {
  return getContentProvider().searchContent(params);
}
