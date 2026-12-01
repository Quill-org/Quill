import type { Metadata } from "next";
import { NewsFilterView } from "@/components/NewsFilterView";
import { buildPageMetadata } from "@/lib/site";
import { getNewsArticles } from "@/services";

export const metadata: Metadata = buildPageMetadata({
  title: "News",
  description:
    "Nigerian and international reporting on education, science, economy, and public policy.",
  path: "/news",
});

export default async function NewsPage() {
  const newsArticles = await getNewsArticles();

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-12">
      <header className="mb-8 max-w-2xl">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Dispatches
        </p>
        <h1 className="mt-2 font-serif text-[36px] sm:text-[42px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]">
          News
        </h1>
        <p className="mt-3 text-[16px] leading-relaxed text-[#6B7280]">
          Verified reporting across Nigeria and international policy desks—covering
          higher education, infrastructure, climate science, and economic governance.
        </p>
      </header>

      <NewsFilterView articles={newsArticles} />
    </div>
  );
}
