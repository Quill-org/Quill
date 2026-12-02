import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/AsyncFeedback";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Create Reader Account",
    description: "Register a Quill reader account.",
    path: "/register",
  }),
  robots: { index: false, follow: false },
};

export default function RegisterPage() {
  return (
    <div className="mx-auto max-w-lg px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <Suspense
        fallback={<LoadingState message="Loading registration form..." />}
      >
        <RegisterForm />
      </Suspense>
    </div>
  );
}
