import type { Metadata } from "next";
import { AdminAnalyticsView } from "@/components/admin/AdminAnalyticsView";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Visitor Analytics",
    description:
      "Vercel Web Analytics integration and Quill platform engagement metrics.",
    path: "/admin/analytics",
  }),
  robots: { index: false, follow: false },
};

export default function AdminAnalyticsPage() {
  return <AdminAnalyticsView />;
}
