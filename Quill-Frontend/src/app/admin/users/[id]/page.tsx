import type { Metadata } from "next";
import { UserDetailPanel } from "@/components/admin/UserDetailPanel";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = {
  ...buildPageMetadata({
    title: "Inspect User Account",
    description:
      "Inspect user metadata, role governance, and suspension controls.",
    path: "/admin/users",
  }),
  robots: { index: false, follow: false },
};

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <UserDetailPanel userId={id} />;
}
