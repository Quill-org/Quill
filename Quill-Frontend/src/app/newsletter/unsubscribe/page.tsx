import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/AsyncFeedback";
import { NewsletterTokenActionView } from "@/components/NewsletterTokenActionView";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Unsubscribe from Briefings",
    description: "Manage your Quill editorial briefing subscription preference.",
    path: "/newsletter/unsubscribe",
  }),
  robots: { index: false, follow: false },
};

export default function NewsletterUnsubscribePage() {
  return (
    <div className="mx-auto max-w-lg px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <Suspense
        fallback={<LoadingState message="Updating newsletter preferences..." />}
      >
        <NewsletterTokenActionView action="unsubscribe" />
      </Suspense>
    </div>
  );
}
