"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import type { FileView } from "@/lib/types";
import { FileIcon } from "./file-icon";

const MAX_NATIVE_THUMB_BYTES = 2 * 1024 * 1024;

/** BMP/ICO/CUR 缩略图：浏览器原生解码，服务端只代理原始图片。 */
export function NativeImageThumb({ file, className }: { file: FileView; className?: string }) {
  const [failed, setFailed] = useState(false);
  const version = file.sha256 || file.updatedAt;
  const src = `/api/files/${file.id}/image${version ? `?v=${encodeURIComponent(version)}` : ""}`;

  if (failed || file.size > MAX_NATIVE_THUMB_BYTES) {
    return <FileIcon name={file.name} mimeType={file.mimeType} className={className} />;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn("shrink-0 rounded-lg object-cover", className)}
    />
  );
}
