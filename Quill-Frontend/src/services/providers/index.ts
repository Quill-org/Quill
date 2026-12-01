import { mockContentProvider } from "./mockProvider";
import { ContentProvider } from "./types";

/**
 * Single provider resolution point.
 * Replace or select an API-backed provider here when backend endpoints are ready.
 */
export function getContentProvider(): ContentProvider {
  return mockContentProvider;
}

export type { ContentProvider } from "./types";
