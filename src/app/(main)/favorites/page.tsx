import type { Metadata } from "next";
import { FavoritesView } from "@/components/files/favorites-view";

export const metadata: Metadata = { title: "收藏" };

export default function FavoritesPage() {
  return <FavoritesView />;
}