import type { Metadata } from "next";
import { AdminSpaces } from "@/components/admin/admin-spaces";

export const metadata: Metadata = { title: "团队空间管理" };

export default function AdminSpacesPage() {
  return <AdminSpaces />;
}