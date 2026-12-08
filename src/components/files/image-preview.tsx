"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useState } from "react";
import { cn } from "@/lib/cn";

/** 图片/GIF 预览：加载完成前显示提示，避免弹窗出现空白区域。 */
export function ImagePreview({
  src,
  name,
  isGif,
  maximized,
}: {
  src: string;
  name: string;
  isGif: boolean;
  maximized: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);

  const setImgRef = useCallback((node: HTMLImageElement | null) => {
    if (node?.complete) setLoaded(true);
  }, []);

  if (error) {
    return <p className="py-8 text-center text-sm text-muted">图片预览失败，请下载后查看。</p>;
  }

  return (
    <div
      className={cn(
        "relative flex min-h-40 items-center justify-center",
        maximized && "min-h-0 flex-1",
      )}
    >
      {!loaded ? (
        <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 animate-spin" />
          {isGif ? "正在加载 GIF…" : "正在加载图片…"}
        </div>
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={setImgRef}
        src={src}
        alt={name}
        onLoad={() => setLoaded(true)}
        onError={() => setError(true)}
        className={cn(
          "mx-auto rounded-lg object-contain transition-opacity",
          !loaded && "opacity-0",
          maximized ? "max-h-full max-w-full" : "max-h-[65dvh]",
        )}
      />
    </div>
  );
}
