"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { Button } from "./index";

/**
 * 列表底部分页条：左侧展示总数，右侧提供首页、上一页、页码跳转、下一页与尾页。
 * 统计单位通过 unit 传入，供不同业务复用统一交互。
 */
export function Pagination({
  page,
  totalPages,
  total,
  unit,
  onPageChange,
  className,
}: {
  page: number;
  totalPages: number;
  total: number;
  unit: string;
  onPageChange: (page: number) => void;
  className?: string;
}) {
  const safeTotalPages = Math.max(1, totalPages);
  // 编辑草稿为 null 时直接展示外部页码，避免用 effect 同步 state 造成级联渲染
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  const pageValue = pageDraft ?? String(page);

  const goToPage = (next: number) => {
    const clamped = Math.min(safeTotalPages, Math.max(1, Math.floor(next) || 1));
    setPageDraft(null);
    onPageChange(clamped);
  };

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted",
        className,
      )}
    >
      <span>
        共 {total} {unit}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => goToPage(1)}>
          首页
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => goToPage(page - 1)}
        >
          上一页
        </Button>
        <span className="flex items-center gap-1 tabular-nums">
          第
          <input
            value={pageValue}
            onChange={(event) => setPageDraft(event.target.value.replace(/[^\d]/g, ""))}
            onKeyDown={(event) => {
              if (event.key === "Enter") goToPage(Number(pageValue));
            }}
            onBlur={() => goToPage(Number(pageValue))}
            aria-label="跳转页码"
            className="h-7 w-11 rounded-md border border-border bg-surface px-1 text-center text-xs text-foreground focus:border-primary focus:outline-none"
          />
          / {safeTotalPages} 页
        </span>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= safeTotalPages}
          onClick={() => goToPage(page + 1)}
        >
          下一页
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= safeTotalPages}
          onClick={() => goToPage(safeTotalPages)}
        >
          尾页
        </Button>
      </div>
    </div>
  );
}