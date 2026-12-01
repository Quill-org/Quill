import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-24 text-center">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        404 — Page Not Found
      </p>
      <h1 className="mt-3 font-serif text-[34px] sm:text-[42px] font-medium tracking-[-0.02em] text-[#111827]">
        This page could not be located.
      </h1>
      <p className="mt-4 text-[16px] text-[#6B7280] leading-relaxed">
        The article or directory entry you requested may have moved or is not
        part of this preview edition.
      </p>
      <div className="mt-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 border border-[#111827] bg-[#FFFFFF] px-4 py-2.5 text-[13px] font-medium text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Return to Quill home</span>
        </Link>
      </div>
    </div>
  );
}
