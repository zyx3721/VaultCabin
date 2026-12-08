"use client";

import { useEffect, useState } from "react";

/**
 * 读取 SVG 文本，经 DOMPurify 清理后生成 Blob URL。
 * 服务端始终按 attachment 返回，这里只在客户端渲染。
 */
export function useSvgObjectUrl(src: string, size: number, maxBytes: number, enabled = true) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tooLarge = size > maxBytes;

  useEffect(() => {
    if (!enabled || tooLarge) return;

    let cancelled = false;
    let objectUrl: string | null = null;
    const controller = new AbortController();

    fetch(src, { credentials: "same-origin", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("SVG 加载失败");
        const text = await response.text();
        if (text.length > maxBytes) throw new Error("SVG 文件过大，请下载后查看。");

        const dompurifyModule = await import("dompurify");
        const clean = dompurifyModule.default.sanitize(text, {
          USE_PROFILES: { svg: true, svgFilters: true },
          FORBID_TAGS: ["foreignObject", "foreignobject"],
        });
        if (!clean.includes("<svg")) throw new Error("SVG 内容无法识别");
        if (cancelled) return;

        objectUrl = URL.createObjectURL(new Blob([clean], { type: "image/svg+xml" }));
        setUrl(objectUrl);
      })
      .catch((reason) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : "SVG 预览失败");
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, maxBytes, tooLarge, enabled]);

  return { url, error, tooLarge };
}
