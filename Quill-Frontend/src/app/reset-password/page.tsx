import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/AsyncFeedback";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Reset Password",
    description: "Set a new password for your Quill reader account.",
    path: "/reset-password",
  }),
  robots: { index: false, follow: false },
};

export default function ResetPasswordPage() {
  return (
    <div className="mx-auto max-w-lg px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <Suspense
        fallback={<LoadingState message="Loading password reset form..." />}
      >
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
