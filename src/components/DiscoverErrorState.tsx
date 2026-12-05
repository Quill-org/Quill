"use client";

import { useRouter } from "next/navigation";
import { ErrorState } from "./AsyncFeedback";

interface DiscoverErrorStateProps {
  message: string;
}

export function DiscoverErrorState({ message }: DiscoverErrorStateProps) {
  const router = useRouter();

  return (
    <section aria-label="Discover error state" className="pt-8">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        Editorial Archive Unavailable
      </p>
      <ErrorState
        title="Unable to load Discover content"
        message={message}
        onRetry={() => router.refresh()}
        retryLabel="Retry"
      />
    </section>
  );
}
