"use client";

import { useRouter } from "next/navigation";
import { ErrorState } from "./AsyncFeedback";

interface GuidesErrorStateProps {
  message: string;
}

export function GuidesErrorState({ message }: GuidesErrorStateProps) {
  const router = useRouter();

  return (
    <section aria-label="Guides error state" className="pt-8">
      <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        Guides Service Unavailable
      </p>
      <ErrorState
        title="Unable to load guides and explainers"
        message={message}
        onRetry={() => router.refresh()}
        retryLabel="Retry"
      />
    </section>
  );
}
