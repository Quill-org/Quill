import { cache } from "react";
import { getContentProvider } from "./providers";

export const getCategories = cache(async () => {
  return getContentProvider().listCategories();
});

export const getTags = cache(async () => {
  return getContentProvider().listTags();
});

export const getAuthors = cache(async () => {
  return getContentProvider().listAuthors();
});

export const getSiteSettings = cache(async () => {
  return getContentProvider().getSiteSettings();
});
