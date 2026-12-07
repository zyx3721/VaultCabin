import type { Metadata } from "next";
import { AdminOverview } from "@/components/admin/admin-overview";

export const metadata: Metadata = { title: "管理后台" };

export default function AdminPage() {
  return <AdminOverview />;
}
