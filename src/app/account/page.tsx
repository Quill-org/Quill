import type { Metadata } from "next";
import { AccountDashboard } from "@/components/auth/AccountDashboard";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Your Account",
    description:
      "Manage your Quill profile, saved reads, security sessions, and workspace tools.",
    path: "/account",
  }),
  robots: { index: false, follow: false },
};

export default function AccountPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 pt-8 sm:pt-12 pb-16">
      <AccountDashboard />
    </div>
  );
}
