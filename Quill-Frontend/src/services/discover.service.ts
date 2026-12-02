import type { DiscoverData } from "@/types/service";
import { getContentProvider } from "./providers";

export async function getDiscoverData(): Promise<DiscoverData> {
  return getContentProvider().getDiscoverData();
}
