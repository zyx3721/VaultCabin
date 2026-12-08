"use client";

import { FolderKanban, Search, Trash2, UserRoundCog } from "lucide-react";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, Input, Modal, Select, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { AdminSpace } from "@/lib/types";

type UserOption = { id: string; name: string; email: string };

export function AdminSpaces() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const { data, isLoading, error, mutate } = useSWR<{
    spaces: AdminSpace[];
    total: number;
    page: number;
    pageSize: number;
  }>(
    `/api/admin/spaces?page=${page}&pageSize=20${query ? `&q=${encodeURIComponent(query)}` : ""}`,
    api.get,
  );
  const { data: usersData } = useSWR<{ users: UserOption[] }>(
    "/api/admin/users/options",
    api.get,
  );
  const spaces = data?.spaces ?? [];
  const users = usersData?.users ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / (data?.pageSize ?? 20)));

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const [transferTarget, setTransferTarget] = useState<AdminSpace | null>(null);
  const [transferUserId, setTransferUserId] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminSpace | null>(null);
  const [deleting, setDeleting] = useState(false);

  const transfer = async () => {
    if (!transferTarget || !transferUserId) return;
    setTransferring(true);
    try {
      await api.post(`/api/admin/spaces/${transferTarget.id}/transfer`, {
        userId: transferUserId,
      });
      toast.success(`空间「${transferTarget.name}」已转让`);
      setTransferTarget(null);
      setTransferUserId("");
      await mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "转让失败");
    } finally {
      setTransferring(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/admin/spaces/${deleteTarget.id}`);
      toast.success(`空间「${deleteTarget.name}」已删除`);
      setDeleteTarget(null);
      await mutate();
      window.dispatchEvent(new Event("vaultcabin:storage-changed"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  };

  const transferOptions = transferTarget
    ? users
        .filter((user) => user.id !== transferTarget.ownerId)
        .map((user) => ({ value: user.id, label: `${user.name}（${user.email}）` }))
    : [];

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">团队空间管理</h2>
        <p className="mt-0.5 text-sm text-muted">
          查看全部团队空间，可转让拥有者或永久删除空间及其内容。
        </p>
      </div>

      <section className="overflow-hidden rounded-xl border border-border bg-surface">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">空间列表</h3>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted" />
              <Input
                placeholder="搜索空间或拥有者"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="h-8 w-56 pl-8 text-xs"
                aria-label="搜索团队空间"
              />
            </div>
            <span className="text-xs text-muted">共 {total} 个空间</span>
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
        ) : spaces.length === 0 ? (
          <EmptyState
            icon={<FolderKanban className="size-6" />}
            title="暂无团队空间"
            description="用户创建团队空间后会显示在这里"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-b border-border bg-surface-muted/60 text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 text-center font-medium">空间名称</th>
                  <th className="w-40 px-4 py-2.5 text-center font-medium">拥有者</th>
                  <th className="w-24 px-4 py-2.5 text-center font-medium">成员</th>
                  <th className="w-28 px-4 py-2.5 text-center font-medium">文件 / 文件夹</th>
                  <th className="w-36 px-4 py-2.5 text-center font-medium">创建时间</th>
                  <th className="w-40 px-4 py-2.5 text-center font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {spaces.map((space) => (
                  <tr key={space.id} className="hover:bg-surface-muted/50">
                    <td className="px-4 py-3 text-center">
                      <p className="truncate font-medium text-foreground">{space.name}</p>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <p className="truncate text-foreground">{space.ownerName}</p>
                      <p className="truncate text-xs text-muted">{space.ownerEmail}</p>
                    </td>
                    <td className="px-4 py-3 text-center text-xs text-muted">
                      {space.memberCount}
                    </td>
                    <td className="px-4 py-3 text-center text-xs text-muted">
                      {space.fileCount} / {space.folderCount}
                    </td>
                    <td className="px-4 py-3 text-center text-xs text-muted">
                      {formatDate(space.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setTransferTarget(space);
                            setTransferUserId("");
                          }}
                        >
                          <UserRoundCog className="size-3.5" />
                          转让
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger hover:bg-danger-soft"
                          onClick={() => setDeleteTarget(space)}
                        >
                          <Trash2 className="size-3.5" />
                          删除
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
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
        open={Boolean(transferTarget)}
        onClose={() => setTransferTarget(null)}
        title="转让团队空间"
        description={`将「${transferTarget?.name ?? ""}」的拥有者转让给其他用户`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setTransferTarget(null)}>
              取消
            </Button>
            <Button
              variant="primary"
              onClick={() => void transfer()}
              loading={transferring}
              disabled={!transferUserId}
            >
              确认转让
            </Button>
          </>
        }
      >
        <Select
          label="目标用户"
          value={transferUserId}
          onChange={setTransferUserId}
          options={transferOptions}
          placeholder="选择新的拥有者"
        />
        <p className="mt-3 text-xs text-muted">
          转让后原拥有者将失去空间管理权限，除非重新作为成员加入。
        </p>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="删除团队空间"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              取消
            </Button>
            <Button variant="danger" onClick={() => void remove()} loading={deleting}>
              永久删除
            </Button>
          </>
        }
      >
        <p className="text-sm text-foreground">
          确定要永久删除空间「{deleteTarget?.name}」吗？
        </p>
        <p className="mt-2 text-xs text-muted">
          空间内全部文件、文件夹、分享与收藏将一并清理，物理文件在无其他引用后删除，此操作不可撤销。
        </p>
      </Modal>
    </div>
  );
}