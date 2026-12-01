import { SearchQuery, SearchResults } from "@/types/service";
import { getContentProvider } from "./providers";

export async function searchContent(
  params: SearchQuery
): Promise<SearchResults> {
  return getContentProvider().search(params);
}
