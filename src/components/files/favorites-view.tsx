"use client";

import { ChevronRight, Download, Star } from "lucide-react";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { FileIcon } from "./file-icon";
import { FileThumb } from "./file-thumb";
import { PreviewModal } from "./preview-modal";
import { Button, EmptyState, Skeleton, Badge } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import { Tooltip } from "@/components/ui/tooltip";
import { PathTooltipContent } from "@/components/ui/path-tooltip-content";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";
import type { FavoriteItem, FileView } from "@/lib/types";

export function FavoritesView() {
  const toast = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data, isLoading, error, mutate } = useSWR<{ items: FavoriteItem[] }>(
    "/api/favorites",
    api.get,
  );
  const [preview, setPreview] = useState<FileView | null>(null);
  const items = data?.items ?? [];
  const queryPreviewId = searchParams.get("preview");
  const queryPreview = queryPreviewId
    ? items.find((item) => item.kind === "file" && item.id === queryPreviewId)
    : undefined;
  const activePreview = preview ?? (queryPreview?.kind === "file" ? queryPreview : null);

  const closePreview = () => {
    setPreview(null);
    if (queryPreviewId) router.replace("/favorites");
  };

  const openFolder = (item: FavoriteItem) => {
    if (item.kind !== "folder") return;
    const params = new URLSearchParams();
    if (item.spaceId) params.set("space", item.spaceId);
    params.set("folder", item.id);
    router.push(`/?${params.toString()}`);
  };

  const download = (item: FavoriteItem) => {
    const link = document.createElement("a");
    link.href =
      item.kind === "folder"
        ? `/api/folders/${item.id}/download`
        : `/api/files/${item.id}/download`;
    if (item.kind === "file") link.download = item.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const unfavorite = async (item: FavoriteItem) => {
    try {
      await api.post("/api/favorites", {
        ...(item.kind === "file" ? { fileId: item.id } : { folderId: item.id }),
        favorite: false,
      });
      toast.success("已取消收藏");
      window.dispatchEvent(new Event("vaultcabin:favorites-changed"));
      void mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败");
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">收藏</h2>
        <p className="mt-0.5 text-sm text-muted">
          收藏的文件和文件夹会集中在这里，方便快速访问。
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
            icon={<Star className="size-6" />}
            title="还没有收藏"
            description="在文件列表的更多操作中选择「收藏」，即可在此快速找到"
          />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="border-b border-border bg-surface-muted/60 text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">名称</th>
                  <th className="w-32 px-4 py-2.5 text-center font-medium">所属空间</th>
                  <th className="w-20 px-4 py-2.5 text-center font-medium">类型</th>
                  <th className="hidden w-24 px-4 py-2.5 text-center font-medium sm:table-cell">
                    大小
                  </th>
                  <th className="hidden w-36 px-4 py-2.5 text-center font-medium md:table-cell">
                    收藏时间
                  </th>
                  <th className="w-36 px-4 py-2.5 text-center font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((item) => (
                  <tr key={`${item.kind}-${item.id}`} className="hover:bg-surface-muted/50">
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
                          onClick={() => {
                            if (item.kind === "file") setPreview(item);
                            else openFolder(item);
                          }}
                          className="flex w-full min-w-0 items-center gap-3 text-left"
                        >
                          {item.kind === "file" ? (
                            <FileThumb file={item} className="size-8" />
                          ) : (
                            <FileIcon name={item.name} kind="folder" className="size-5 shrink-0" />
                          )}
                          <span className="truncate text-foreground">{item.name}</span>
                          <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />
                          {item.kind === "folder" ? (
                            <ChevronRight className="size-3.5 shrink-0 text-muted" />
                          ) : null}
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
                    <td className="px-4 py-3 text-center text-xs text-muted">
                      {item.kind === "file" ? "文件" : "文件夹"}
                    </td>
                    <td className="hidden px-4 py-3 text-center text-xs tabular-nums text-muted sm:table-cell">
                      {item.kind === "file" ? formatBytes(item.size) : "-"}
                    </td>
                    <td className="hidden px-4 py-3 text-center text-xs text-muted md:table-cell">
                      {formatDate(item.favoritedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-center gap-1">
                        <Button variant="ghost" size="sm" onClick={() => download(item)}>
                          <Download className="size-3.5" />
                          下载
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-muted"
                          onClick={() => void unfavorite(item)}
                        >
                          取消收藏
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

      {activePreview ? (
        <PreviewModal key={activePreview.id} item={activePreview} onClose={closePreview} />
      ) : null}
    </div>
  );
}