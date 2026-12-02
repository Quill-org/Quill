import { apiContentProvider } from "./apiProvider";
import { mockContentProvider } from "./mockProvider";
import { selectContentProvider } from "./selector";
import type { ContentProvider } from "./types";

/**
 * Single centralized provider resolution point.
 * Uses `NEXT_PUBLIC_QUILL_DATA_SOURCE` (`"mock"` by default, or `"api"`).
 */
export function getContentProvider(): ContentProvider {
  return selectContentProvider({
    mockProvider: mockContentProvider,
    apiProvider: apiContentProvider,
  });
}

export {
  apiContentProvider,
  createApiContentProvider,
  isPendingApiCapabilityError,
  PendingApiCapabilityError,
  type ApiContentProvider,
  type ApiProviderCapability,
} from "./apiProvider";
export { mockContentProvider } from "./mockProvider";
export {
  resolveConfiguredDataSource,
  selectContentProvider,
  type ProviderSelectionOptions,
} from "./selector";
export type { ContentProvider } from "./types";
