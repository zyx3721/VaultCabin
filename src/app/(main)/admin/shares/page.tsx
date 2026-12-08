import type { Metadata } from "next";
import { AdminShares } from "@/components/admin/admin-shares";

export const metadata: Metadata = { title: "分享管理" };

export default function AdminSharesPage() {
  return <AdminShares />;
}
