import {
  File,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Folder,
  Image as ImageIcon,
  Music,
  Presentation,
  Video,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { fileKind, type FileKind } from "@/lib/format";

const KIND_STYLES: Record<FileKind, { icon: typeof File; className: string }> = {
  image: { icon: ImageIcon, className: "text-emerald-500" },
  video: { icon: Video, className: "text-violet-500" },
  audio: { icon: Music, className: "text-amber-500" },
  pdf: { icon: FileText, className: "text-red-500" },
  text: { icon: FileText, className: "text-blue-500" },
  word: { icon: FileText, className: "text-blue-600" },
  sheet: { icon: FileSpreadsheet, className: "text-green-600" },
  slides: { icon: Presentation, className: "text-orange-600" },
  archive: { icon: FileArchive, className: "text-orange-500" },
  file: { icon: File, className: "text-slate-400" },
};

export function FileIcon({
  name,
  mimeType,
  kind = "file",
  className,
}: {
  name: string;
  mimeType?: string | null;
  kind?: "folder" | "file";
  className?: string;
}) {
  if (kind === "folder") {
    return <Folder className={cn("text-primary", className)} aria-hidden="true" />;
  }

  const resolved = fileKind(name, mimeType);
  const style = KIND_STYLES[resolved];
  const Icon = style.icon;

  return <Icon className={cn(style.className, className)} aria-hidden="true" />;
}

export function SpreadsheetIcon({ className }: { className?: string }) {
  return <FileSpreadsheet className={cn("text-green-600", className)} aria-hidden="true" />;
}