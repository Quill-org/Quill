import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/AsyncFeedback";
import { VerifyEmailView } from "@/components/auth/VerifyEmailView";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Verify Email",
    description: "Verify your Quill reader account email address.",
    path: "/verify-email",
  }),
  robots: { index: false, follow: false },
};

export default function VerifyEmailPage() {
  return (
    <div className="mx-auto max-w-lg px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <Suspense
        fallback={<LoadingState message="Loading email verification..." />}
      >
        <VerifyEmailView />
      </Suspense>
    </div>
  );
}
