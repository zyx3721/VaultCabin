import type { Metadata } from "next";
import { FileBrowser } from "@/components/files/file-browser";

export const metadata: Metadata = { title: "我的文件" };

export default function HomePage() {
  return <FileBrowser />;
}