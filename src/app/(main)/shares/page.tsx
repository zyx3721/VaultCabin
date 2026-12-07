import type { Metadata } from "next";
import { SharesView } from "@/components/share/shares-view";

export const metadata: Metadata = { title: "我的分享" };

export default function SharesPage() {
  return <SharesView />;
}