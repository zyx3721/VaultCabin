import type { Metadata } from "next";
import { RecentView } from "@/components/files/recent-view";

export const metadata: Metadata = { title: "最近访问" };

export default function RecentPage() {
  return <RecentView />;
}