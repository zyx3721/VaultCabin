"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { useSvgObjectUrl } from "./use-svg-object-url";

const MAX_SVG_BYTES = 2 * 1024 * 1024;

/**
 * SVG 预览：服务端按 attachment 返回，前端取文本后经 DOMPurify 清理，
 * 再以 Blob URL 交给 <img> 渲染（SVG 作为图片加载时脚本不会执行）。
 */
export function SvgPreview({
  src,
  name,
  size,
  maximized,
}: {
  src: string;
  name: string;
  size: number;
  maximized: boolean;
}) {
  const { url, error, tooLarge } = useSvgObjectUrl(src, size, MAX_SVG_BYTES);
  const [failed, setFailed] = useState(false);
  const message = error ?? (failed ? "SVG 预览失败，请下载后查看。" : null);

  if (tooLarge) {
    return <p className="py-8 text-center text-sm text-muted">SVG 文件过大，请下载后查看。</p>;
  }

  if (message) {
    return <p className="py-8 text-center text-sm text-muted">{message}</p>;
  }

  if (!url) {
    return (
      <div className="flex h-40 items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="size-4 animate-spin" /> 正在加载 SVG…
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={name}
      onError={() => setFailed(true)}
      className={cn(
        "mx-auto rounded-lg object-contain",
        maximized ? "max-h-full max-w-full" : "max-h-[65dvh]",
      )}
    />
  );
}
