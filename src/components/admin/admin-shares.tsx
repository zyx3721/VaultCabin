"use client";

import { Search, Share2, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Badge, Button, EmptyState, Input, Modal, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import { useToast } from "@/components/ui/toast";
import { FileIcon } from "@/components/files/file-icon";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { ShareView } from "@/lib/types";

const STATUS_META: Record<
  ShareView["status"],
  { label: string; tone: "success" | "warning" | "danger" }
> = {
  active: { label: "有效", tone: "success" },
  expired: { label: "已过期", tone: "warning" },
  exhausted: { label: "次数用尽", tone: "warning" },
  invalid: { label: "已失效", tone: "danger" },
};

export function AdminShares() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ShareView | null>(null);
  const [deleting, setDeleting] = useState(false);

  const { data, isLoading, error, mutate } = useSWR<{
    shares: ShareView[];
    total: number;
    page: number;
    pageSize: number;
  }>(
    `/api/admin/shares?page=${page}&pageSize=20${query ? `&q=${encodeURIComponent(query)}` : ""}`,
    api.get,
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const shares = data?.shares ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / (data?.pageSize ?? 20)));

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/shares/${deleteTarget.id}`);
      toast.success("分享已取消，创建者会收到通知");
      setDeleteTarget(null);
      await mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "取消失败");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">分享管理</h2>
        <p className="mt-0.5 text-sm text-muted">
          查看全部分享链接的访问与下载情况，可取消员工创建的分享。
        </p>
      </div>

      <section className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Share2 className="size-4 text-primary" />
            <h3 className="text-sm font-semibold text-foreground">全部分享</h3>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
              <Input
                placeholder="搜索分享内容或分享人"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="h-8 w-56 pl-8 text-xs"
                aria-label="搜索分享"
              />
            </div>
            <span className="text-xs text-muted">共 {total} 个分享</span>
          </div>
        </div>

        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </div>
        ) : error ? (
          <div className="p-4">
            <ErrorState onRetry={() => void mutate()} />
          </div>
        ) : shares.length === 0 ? (
          <EmptyState
            icon={<Share2 className="size-6" />}
            title="暂无分享"
            description="用户创建分享后会显示在这里"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-sm">
              <thead className="border-b border-border bg-surface-muted/60 text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">分享内容</th>
                  <th className="w-48 px-4 py-2.5 text-center font-medium">分享人</th>
                  <th className="w-36 px-4 py-2.5 text-center font-medium">所属空间</th>
                  <th className="w-24 px-4 py-2.5 text-center font-medium">状态</th>
                  <th className="w-28 px-4 py-2.5 text-center font-medium">访问 / 下载</th>
                  <th className="w-36 px-4 py-2.5 text-center font-medium">最近访问</th>
                  <th className="w-32 px-4 py-2.5 text-center font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shares.map((share) => {
                  const meta = STATUS_META[share.status];
                  return (
                    <tr key={share.id} className="hover:bg-surface-muted/50">
                      <td className="px-4 py-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <FileIcon
                            name={share.name}
                            kind={share.kind}
                            className="size-5 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-foreground">{share.name}</p>
                            <p className="text-xs text-muted">
                              {share.kind === "file" ? "文件" : "文件夹"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <p className="truncate text-sm text-foreground">
                          {share.ownerName || "未知用户"}
                        </p>
                        <p className="truncate text-xs text-muted">{share.ownerEmail}</p>
                      </td>
                      <td className="px-4 py-3 text-center text-xs">
                        {share.spaceName ? (
                          <Badge tone="primary">{share.spaceName}</Badge>
                        ) : (
                          <span className="text-muted">个人空间</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                      <td className="px-4 py-3 text-center text-xs text-muted">
                        {share.viewCount} / {share.downloadCount}
                      </td>
                      <td className="px-4 py-3 text-center text-xs text-muted">
                        {share.lastAccessedAt ? formatDate(share.lastAccessedAt) : "-"}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger hover:bg-danger-soft"
                          onClick={() => setDeleteTarget(share)}
                        >
                          <Trash2 className="size-3.5" />
                          取消
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted">
          <span>
            第 {data?.page ?? page} / {totalPages} 页
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              上一页
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((current) => current + 1)}
            >
              下一页
            </Button>
          </div>
        </div>
      </section>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="取消分享"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              保留
            </Button>
            <Button variant="danger" loading={deleting} onClick={() => void remove()}>
              取消分享
            </Button>
          </>
        }
      >
        <p className="text-sm text-foreground">
          确定取消「{deleteTarget?.name}」的分享吗？
        </p>
        <p className="mt-2 text-xs text-muted">
          取消后链接立即失效，并通知分享创建者 {deleteTarget?.ownerName}。
        </p>
      </Modal>
    </div>
  );
}
