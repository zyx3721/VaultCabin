"use client";

import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import type { RefObject } from "react";

export function DocumentSearchBar({
  inputRef,
  term,
  onTermChange,
  active,
  total,
  truncated,
  onNext,
  onPrev,
  onClose,
}: {
  inputRef: RefObject<HTMLInputElement | null>;
  term: string;
  onTermChange: (value: string) => void;
  active: number;
  total: number;
  truncated: boolean;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center gap-2 border-b border-border bg-surface px-3 py-2">
      <Search className="size-4 shrink-0 text-muted" />
      <input
        ref={inputRef}
        value={term}
        onChange={(event) => onTermChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (event.shiftKey) onPrev();
            else onNext();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
        placeholder="搜索当前文件"
        className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-2 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-[var(--primary)]/20"
      />
      <span className="w-16 text-center text-xs text-muted">
        {total > 0
          ? `${active + 1}/${total}${truncated ? "+" : ""}`
          : term.trim()
            ? "无匹配"
            : "输入关键词"}
      </span>
      <button
        type="button"
        aria-label="上一个匹配"
        onClick={onPrev}
        disabled={total === 0}
        className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-surface-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
      >
        <ChevronUp className="size-4" />
      </button>
      <button
        type="button"
        aria-label="下一个匹配"
        onClick={onNext}
        disabled={total === 0}
        className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-surface-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40"
      >
        <ChevronDown className="size-4" />
      </button>
      <button
        type="button"
        aria-label="关闭搜索"
        onClick={onClose}
        className="inline-flex size-8 items-center justify-center rounded-md text-muted hover:bg-surface-muted hover:text-foreground"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
