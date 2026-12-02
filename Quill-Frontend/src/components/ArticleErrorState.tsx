"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ErrorState } from "./AsyncFeedback";

interface ArticleErrorStateProps {
  message: string;
}

export function ArticleErrorState({ message }: ArticleErrorStateProps) {
  const router = useRouter();

  return (
    <section aria-label="Article error state" className="py-6">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        Editorial Service Error
      </p>
      <ErrorState
        title="Unable to load this article"
        message={message}
        onRetry={() => router.refresh()}
        retryLabel="Retry"
      />
      <div className="mt-6">
        <Link
          href="/"
          className="text-[13px] font-medium text-[#111827] hover:text-[#2563EB] transition-colors"
        >
          Return to Quill home
        </Link>
      </div>
    </section>
  );
}
