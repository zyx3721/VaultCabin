"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "./index";

export function ErrorState({
  title = "加载失败",
  description,
  onRetry,
  className,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      className={
        className ??
        "flex flex-col items-center justify-center gap-3 rounded-xl border border-danger/20 bg-surface px-4 py-10 text-center"
      }
    >
      <div className="flex size-10 items-center justify-center rounded-full bg-danger-soft text-danger">
        <AlertTriangle className="size-5" />
      </div>
      <div>
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="mt-1 text-xs text-muted">
          {description ?? "请求处理失败，请检查网络或稍后重试。"}
        </p>
      </div>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw className="size-3.5" />
          重试
        </Button>
      ) : null}
    </div>
  );
}
