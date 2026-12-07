"use client";

import type { RefObject } from "react";
import { cn } from "@/lib/cn";
import type { DocumentSearchMatch } from "./use-document-search";

export function DocumentSearchHighlights({
  content,
  matches,
  active,
  wrap,
  containerRef,
}: {
  content: string;
  matches: DocumentSearchMatch[];
  active: number;
  wrap: boolean;
  containerRef: RefObject<HTMLDivElement | null>;
}) {
  if (matches.length === 0) return null;

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  matches.forEach((match, index) => {
    if (match.start > cursor) parts.push(content.slice(cursor, match.start));
    parts.push(
      <mark
        key={`${match.start}-${index}`}
        className={cn(
          "rounded-sm text-transparent underline decoration-2 underline-offset-2 [box-decoration-break:clone]",
          index === active
            ? "bg-amber-300/40 decoration-amber-600 dark:bg-amber-400/20 dark:decoration-amber-300"
            : "bg-amber-200/25 decoration-amber-400/80 dark:bg-amber-300/15 dark:decoration-amber-300/70",
        )}
      >
        {content.slice(match.start, match.end)}
      </mark>,
    );
    cursor = match.end;
  });
  if (cursor < content.length) parts.push(content.slice(cursor));

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 select-none overflow-hidden p-4 font-mono text-[13px] leading-6 text-transparent",
        wrap ? "whitespace-pre-wrap" : "whitespace-pre",
      )}
    >
      {parts}
    </div>
  );
}
