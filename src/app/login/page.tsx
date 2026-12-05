import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/AsyncFeedback";
import { LoginForm } from "@/components/auth/LoginForm";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Sign In",
    description: "Sign in to your Quill reader account.",
    path: "/login",
  }),
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <div className="mx-auto max-w-lg px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <Suspense fallback={<LoadingState message="Loading sign-in form..." />}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
