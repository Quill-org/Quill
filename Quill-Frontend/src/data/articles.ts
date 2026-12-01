import { Article } from "@/types/content";
import { GUIDES_ARTICLES } from "./articles/guides";
import { NEWS_ARTICLES } from "./articles/news";
import { SERIES_A_ARTICLES } from "./articles/series-a";
import { SERIES_B_ARTICLES } from "./articles/series-b";
import { SERIES_C_ARTICLES } from "./articles/series-c";
import { SERIES_D_ARTICLES } from "./articles/series-d";
import { SERIES_E_ARTICLES } from "./articles/series-e";

export const ALL_ARTICLES: Article[] = [
  ...SERIES_E_ARTICLES,
  ...SERIES_A_ARTICLES,
  ...SERIES_B_ARTICLES,
  ...SERIES_C_ARTICLES,
  ...SERIES_D_ARTICLES,
  ...NEWS_ARTICLES,
  ...GUIDES_ARTICLES,
];
