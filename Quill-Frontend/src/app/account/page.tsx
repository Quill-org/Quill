import type { Metadata } from "next";
import { AccountDashboard } from "@/components/auth/AccountDashboard";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Reader Account",
    description:
      "Manage your Quill reader profile, password security, and active sessions.",
    path: "/account",
  }),
  robots: { index: false, follow: false },
};

export default function AccountPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <header className="border-b border-[#E5E7EB] pb-6 mb-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Account Settings
        </p>
        <h1 className="mt-2 font-serif text-[34px] sm:text-[40px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]">
          Your Quill Account
        </h1>
        <p className="mt-2 text-[15px] text-[#6B7280]">
          Review your reader profile, manage active browser sessions, and keep
          your password up to date.
        </p>
      </header>

      <AccountDashboard />
    </div>
  );
}
