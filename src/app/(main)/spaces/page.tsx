import type { Metadata } from "next";
import { SpacesView } from "@/components/spaces/spaces-view";

export const metadata: Metadata = { title: "团队空间" };

export default function SpacesPage() {
  return <SpacesView />;
}
