"use client";

import { useRouter } from "next/navigation";
import { ErrorState } from "./AsyncFeedback";

interface HomepageErrorStateProps {
  message: string;
}

export function HomepageErrorState({ message }: HomepageErrorStateProps) {
  const router = useRouter();

  return (
    <section aria-label="Homepage error state" className="py-6">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        Editorial Service Unavailable
      </p>
      <ErrorState
        title="Unable to load homepage content"
        message={message}
        onRetry={() => router.refresh()}
        retryLabel="Retry"
      />
    </section>
  );
}
