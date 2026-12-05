import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Forgot Password",
    description: "Request a password reset link for your Quill reader account.",
    path: "/forgot-password",
  }),
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto max-w-lg px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <ForgotPasswordForm />
    </div>
  );
}
