import type { Metadata } from "next";
import { ApplyWriterForm } from "@/components/ApplyWriterForm";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = buildPageMetadata({
  title: "Become a Writer",
  description:
    "Apply to contribute original, source-verified reporting, explainers, and practical guides to Quill.",
  path: "/apply-writer",
});

export default function ApplyWriterPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <header className="mb-10 max-w-2xl">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Contributors
        </p>
        <h1 className="mt-2 font-serif text-[36px] sm:text-[44px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.1]">
          Become a Writer for Quill
        </h1>
        <p className="mt-3 text-[16px] leading-relaxed text-[#6B7280]">
          We work with researchers, journalists, and domain specialists who
          value clarity, accuracy, and verifiable sources. Complete every
          section below to be considered by our editorial administrators.
        </p>
      </header>

      <ApplyWriterForm />
    </div>
  );
}
