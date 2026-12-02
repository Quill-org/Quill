"use client";

import { useRouter } from "next/navigation";
import { ErrorState } from "./AsyncFeedback";

interface NewsErrorStateProps {
  message: string;
}

export function NewsErrorState({ message }: NewsErrorStateProps) {
  const router = useRouter();

  return (
    <section aria-label="News error state" className="py-4">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        News Feed Unavailable
      </p>
      <ErrorState
        title="Unable to load news dispatches"
        message={message}
        onRetry={() => router.refresh()}
        retryLabel="Retry"
      />
    </section>
  );
}
