"use client";

import Link from "next/link";
import { ErrorState } from "@/components/AsyncFeedback";

interface RootErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function RootError({ reset }: RootErrorProps) {
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 py-20">
      <p className="mb-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        Editorial Service Error
      </p>
      <ErrorState
        title="This page could not be loaded right now"
        message="An unexpected error occurred while loading Quill content. Please retry or return to the homepage."
        onRetry={reset}
        retryLabel="Reload page"
      />
      <div className="mt-6">
        <Link
          href="/"
          className="text-[13px] font-medium text-[#111827] hover:text-[#2563EB] transition-colors"
        >
          Return to Quill home
        </Link>
      </div>
    </div>
  );
}
