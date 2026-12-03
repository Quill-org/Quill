import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/AsyncFeedback";
import { NewsletterTokenActionView } from "@/components/NewsletterTokenActionView";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Confirm Newsletter Subscription",
    description: "Confirm your Quill editorial briefing subscription.",
    path: "/newsletter/confirm",
  }),
  robots: { index: false, follow: false },
};

export default function NewsletterConfirmPage() {
  return (
    <div className="mx-auto max-w-lg px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <Suspense
        fallback={<LoadingState message="Confirming newsletter subscription..." />}
      >
        <NewsletterTokenActionView action="confirm" />
      </Suspense>
    </div>
  );
}
