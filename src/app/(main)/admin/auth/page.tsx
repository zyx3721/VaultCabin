import type { Metadata } from "next";
import { AuthSettingsView } from "@/components/admin/auth-settings-view";

export const metadata: Metadata = { title: "认证配置" };

export default function AdminAuthPage() {
  return <AuthSettingsView />;
}
