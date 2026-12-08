"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import type { FileView } from "@/lib/types";
import { FileIcon } from "./file-icon";
import { useSvgObjectUrl } from "./use-svg-object-url";

const MAX_SVG_THUMB_BYTES = 512 * 1024;

/** SVG 列表缩略图：客户端清理后渲染，服务端只提供原始文本。 */
export function SvgThumb({ file, className }: { file: FileView; className?: string }) {
  const [visible, setVisible] = useState(false);
  const placeholderRef = useRef<HTMLSpanElement | null>(null);
  const version = file.sha256 || file.updatedAt;
  const src = `/api/files/${file.id}/svg${version ? `?v=${encodeURIComponent(version)}` : ""}`;
  const { url } = useSvgObjectUrl(src, file.size, MAX_SVG_THUMB_BYTES, visible);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const node = placeholderRef.current;
    if (!node || visible) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  if (!visible) {
    return (
      <span ref={placeholderRef} aria-hidden className={cn("inline-flex shrink-0", className)}>
        <FileIcon name={file.name} mimeType={file.mimeType} className="size-full" />
      </span>
    );
  }

  if (!url || failed) {
    return <FileIcon name={file.name} mimeType={file.mimeType} className={className} />;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn("shrink-0 rounded-lg object-cover", className)}
    />
  );
}
