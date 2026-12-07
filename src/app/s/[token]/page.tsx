import type { Metadata } from "next";
import { PublicShareView } from "@/components/share/public-share-view";

export const metadata: Metadata = { title: "分享文件" };

export default async function SharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <PublicShareView token={token} />;
}