"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { fileKind } from "@/lib/format";
import type { FileView } from "@/lib/types";
import { FileIcon } from "./file-icon";

/** 图片使用服务端缩略图，失败时回退类型图标。 */
export function FileThumb({ file, className }: { file: FileView; className?: string }) {
  const [failed, setFailed] = useState(false);
  const isImage =
    fileKind(file.name, file.mimeType) === "image" && file.mimeType !== "image/svg+xml";

  if (!isImage || failed) {
    return <FileIcon name={file.name} mimeType={file.mimeType} className={className} />;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/api/files/${file.id}/thumbnail`}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn("shrink-0 rounded-lg object-cover", className)}
    />
  );
}