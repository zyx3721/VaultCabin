"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

/**
 * 项目统一悬浮提示：替代浏览器原生 title。
 * 通过 Portal + fixed 定位渲染，避免被表格、弹窗或滚动容器的 overflow 裁切；
 * 同时根据视口空间自动上下翻转并在左右边缘内收。
 */
export function Tooltip({
  content,
  children,
  side = "top",
  align = "center",
  multiline = false,
  matchWidth = false,
  fitViewport = false,
  className,
}: {
  content: React.ReactNode;
  children: React.ReactNode;
  side?: "top" | "bottom" | "right";
  align?: "center" | "left";
  multiline?: boolean;
  matchWidth?: boolean;
  fitViewport?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{
    left: number;
    top: number;
    side: "top" | "bottom" | "right";
    width: number;
  } | null>(null);
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  const show = () => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const estimatedHeight = multiline ? 64 : 30;
    const resolvedSide =
      side === "right" ? "right" : rect.top < estimatedHeight + 8 ? "bottom" : side;
    setAnchor({
      left:
        resolvedSide === "right"
          ? rect.right + 8
          : align === "left"
            ? matchWidth
              ? rect.left
              : rect.left + 8
            : rect.left + rect.width / 2,
      top:
        resolvedSide === "right"
          ? rect.top + rect.height / 2
          : resolvedSide === "top"
            ? rect.top - 6
            : rect.bottom + 6,
      side: resolvedSide,
      width: rect.width,
    });
    setOpen(true);
  };

  const hide = () => setOpen(false);

  useLayoutEffect(() => {
    if (!open || !anchor || !tooltipRef.current) return;
    const element = tooltipRef.current;
    element.style.left = `${anchor.left}px`;
    element.style.top = `${anchor.top}px`;
    if (matchWidth) {
      element.style.maxWidth = `${fitViewport ? window.innerWidth - 16 : anchor.width}px`;
    }

    const rect = element.getBoundingClientRect();
    if (anchor.side === "right") {
      let shiftY = 0;
      if (rect.top < 8) shiftY = 8 - rect.top;
      else if (rect.bottom > window.innerHeight - 8) {
        shiftY = window.innerHeight - 8 - rect.bottom;
      }
      if (shiftY !== 0) element.style.top = `${anchor.top + shiftY}px`;
      return;
    }

    let shift = 0;
    if (rect.left < 8) shift = 8 - rect.left;
    else if (rect.right > window.innerWidth - 8) {
      shift = window.innerWidth - 8 - rect.right;
    }
    if (shift !== 0) element.style.left = `${anchor.left + shift}px`;
  }, [open, anchor, content, matchWidth, fitViewport]);

  return (
    <span
      ref={wrapperRef}
      className={cn("relative inline-flex", className)}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {open && anchor
        ? createPortal(
            <div
              ref={tooltipRef}
              role="tooltip"
              style={{ position: "fixed", left: anchor.left, top: anchor.top, zIndex: 120 }}
              className={cn(
                "pointer-events-none rounded-md bg-foreground px-2 py-1 text-[11px] font-medium leading-snug text-background shadow-lg",
                anchor.side === "right"
                  ? "-translate-y-1/2"
                  : align === "left"
                    ? ""
                    : "-translate-x-1/2",
                anchor.side === "top" ? "-translate-y-full" : "",
                multiline
                  ? matchWidth
                    ? "w-max whitespace-normal break-words text-left"
                    : "w-max max-w-64 whitespace-normal break-words text-center"
                  : matchWidth
                    ? "w-max whitespace-nowrap"
                    : "w-max max-w-[calc(100vw-16px)] whitespace-nowrap",
              )}
            >
              {content}
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}
