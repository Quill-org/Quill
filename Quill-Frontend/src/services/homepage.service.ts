import type { HomepageData } from "@/types/service";
import { getContentProvider } from "./providers";

export async function getHomepageData(): Promise<HomepageData> {
  return getContentProvider().getHomepageData();
}
