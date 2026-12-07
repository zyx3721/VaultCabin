import type { Metadata } from "next";
import { AdminAudit } from "@/components/admin/admin-audit";

export const metadata: Metadata = { title: "操作审计" };

export default function AdminAuditPage() {
  return <AdminAudit />;
}
