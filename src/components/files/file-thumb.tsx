"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { fileKind, isNativeImageFile, isSvgFile } from "@/lib/format";
import type { FileView } from "@/lib/types";
import { FileIcon } from "./file-icon";
import { NativeImageThumb } from "./native-image-thumb";
import { SvgThumb } from "./svg-thumb";

/** 图片使用服务端缩略图，失败时回退类型图标。 */
export function FileThumb({ file, className }: { file: FileView; className?: string }) {
  const [failed, setFailed] = useState(false);

  if (isSvgFile(file.name, file.mimeType)) {
    return (
      <SvgThumb
        key={`${file.id}:${file.sha256 || file.updatedAt}`}
        file={file}
        className={className}
      />
    );
  }

  if (isNativeImageFile(file.name, file.mimeType)) {
    return (
      <NativeImageThumb
        key={`${file.id}:${file.sha256 || file.updatedAt}`}
        file={file}
        className={className}
      />
    );
  }

  const isImage = fileKind(file.name, file.mimeType) === "image";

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
