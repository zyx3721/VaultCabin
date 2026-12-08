"use client";

import { Clock, Download } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { FileThumb } from "./file-thumb";
import { PreviewModal } from "./preview-modal";
import { Button, EmptyState, Skeleton, Badge } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import { Tooltip } from "@/components/ui/tooltip";
import { PathTooltipContent } from "@/components/ui/path-tooltip-content";
import { api } from "@/lib/api";
import { RECENT_FILES_LIMIT } from "@/lib/constants";
import { formatBytes, formatDate } from "@/lib/format";
import type { FileView } from "@/lib/types";

export function RecentView() {
  const { data, isLoading, error, mutate } = useSWR<{ items: FileView[] }>(
    "/api/files/recent",
    api.get,
  );
  const [preview, setPreview] = useState<FileView | null>(null);
  const items = data?.items ?? [];

  const download = (item: FileView) => {
    const link = document.createElement("a");
    link.href = `/api/files/${item.id}/download`;
    link.download = item.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">最近访问</h2>
        <p className="mt-0.5 text-sm text-muted">
          预览或下载过的文件会按时间倒序显示，最多展示最近 {RECENT_FILES_LIMIT} 条。
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-14 w-full" />
          ))}
        </div>
      ) : error ? (
        <ErrorState onRetry={() => void mutate()} />
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState
            icon={<Clock className="size-6" />}
            title="还没有访问记录"
            description="预览或下载文件后，会在这里留下最近访问记录"
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="border-b border-border bg-surface-muted/60 text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">名称</th>
                  <th className="w-32 px-4 py-2.5 text-center font-medium">所属空间</th>
                  <th className="hidden w-24 px-4 py-2.5 text-center font-medium sm:table-cell">
                    大小
                  </th>
                  <th className="hidden w-36 px-4 py-2.5 text-center font-medium md:table-cell">
                    最近访问
                  </th>
                  <th className="w-28 px-4 py-2.5 text-center font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-surface-muted/50">
                    <td className="px-4 py-3">
                      <Tooltip
                        content={<PathTooltipContent path={item.path ?? item.name} />}
                        multiline
                        align="left"
                        matchWidth
                        fitViewport
                        className="flex w-full min-w-0"
                      >
                        <button
                          type="button"
                          onClick={() => setPreview(item)}
                          className="flex w-full min-w-0 items-center gap-3 text-left"
                        >
                          <FileThumb file={item} className="size-8" />
                          <span className="truncate text-foreground">{item.name}</span>
                        </button>
                      </Tooltip>
                    </td>
                    <td className="px-4 py-3 text-center text-xs">
                      {item.spaceName ? (
                        <Badge tone="primary">{item.spaceName}</Badge>
                      ) : (
                        <span className="text-muted">个人空间</span>
                      )}
                    </td>
                    <td className="hidden px-4 py-3 text-center text-xs tabular-nums text-muted sm:table-cell">
                      {formatBytes(item.size)}
                    </td>
                    <td className="hidden px-4 py-3 text-center text-xs text-muted md:table-cell">
                      {formatDate(item.lastAccessedAt ?? item.updatedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-center">
                        <Button variant="ghost" size="sm" onClick={() => download(item)}>
                          <Download className="size-3.5" />
                          下载
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {preview ? (
        <PreviewModal key={preview.id} item={preview} onClose={() => setPreview(null)} />
      ) : null}
    </div>
  );
}
