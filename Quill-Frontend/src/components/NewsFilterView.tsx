"use client";

import { useState } from "react";
import { Article, NewsRegion } from "@/types/content";
import { ArticleCard } from "./ArticleCard";
import { EmptyState } from "./EmptyState";
import { FilterBar } from "./FilterBar";

interface NewsFilterViewProps {
  articles: Article[];
}

const REGION_OPTIONS: readonly ("All" | NewsRegion)[] = [
  "All",
  "Nigeria",
  "International",
];

export function NewsFilterView({ articles }: NewsFilterViewProps) {
  const [region, setRegion] = useState<"All" | NewsRegion>("All");

  const filtered =
    region === "All"
      ? articles
      : articles.filter((article) => article.region === region);

  return (
    <div>
      <FilterBar
        options={REGION_OPTIONS}
        selected={region}
        onSelect={setRegion}
        ariaLabel="Filter news by region"
      />

      {filtered.length > 0 ? (
        <div className="mt-8 grid grid-cols-1 gap-10 md:grid-cols-2">
          {filtered.map((article) => (
            <ArticleCard
              key={article.slug}
              article={article}
              variant="editorial"
            />
          ))}
        </div>
      ) : articles.length === 0 ? (
        <EmptyState
          title="No published news dispatches yet"
          description="Verified news dispatches across Nigerian and international desks will appear here once published."
        />
      ) : (
        <EmptyState
          title="No dispatches in this region yet"
          description={`No published news entries currently match the "${region}" filter.`}
          actionLabel="Show all news"
          onAction={() => setRegion("All")}
        />
      )}
    </div>
  );
}
