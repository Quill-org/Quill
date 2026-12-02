"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ErrorState } from "./AsyncFeedback";

interface OpportunityErrorStateProps {
  message: string;
  showBackLink?: boolean;
}

export function OpportunityErrorState({
  message,
  showBackLink = false,
}: OpportunityErrorStateProps) {
  const router = useRouter();

  return (
    <section aria-label="Opportunities error state" className="py-4">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        Opportunities Directory Unavailable
      </p>
      <ErrorState
        title="Unable to load opportunity details"
        message={message}
        onRetry={() => router.refresh()}
        retryLabel="Retry"
      />
      {showBackLink && (
        <div className="mt-6">
          <Link
            href="/opportunities"
            className="text-[13px] font-medium text-[#111827] hover:text-[#2563EB] transition-colors"
          >
            Back to Opportunities
          </Link>
        </div>
      )}
    </section>
  );
}
