"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-danger-soft text-danger">
        <AlertTriangle className="size-6" />
      </div>
      <div>
        <h2 className="text-lg font-semibold text-foreground">页面加载失败</h2>
        <p className="mt-1 max-w-md text-sm text-muted">
          {error.message || "请求处理时发生异常，请重试或返回文件列表。"}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="primary" onClick={reset}>
          <RefreshCw className="size-4" />
          重试
        </Button>
        <Link
          href="/"
          className="inline-flex h-9 items-center justify-center rounded-lg border border-border bg-surface px-3 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
        >
          返回我的文件
        </Link>
      </div>
    </div>
  );
}
