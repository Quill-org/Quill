import { databaseProvider } from "./databaseProvider";
import type { ContentProvider } from "./types";

export function getContentProvider(): ContentProvider {
  return databaseProvider;
}
