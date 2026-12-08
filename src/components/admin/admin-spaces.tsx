"use client";

import { FolderKanban, Gauge, Plus, Search, Trash2, UserRoundCog } from "lucide-react";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, Input, Modal, Select, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatBytes, formatDate, quotaPercent } from "@/lib/format";
import type { AdminSpace } from "@/lib/types";

type UserOption = { id: string; name: string; email: string };
const GB = 1024 ** 3;

function parseQuotaGb(value: string): number | null {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 1) return null;
  return Math.floor(amount * GB);
}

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
  const { data: usersData } = useSWR<{ users: UserOption[] }>("/api/admin/users/options", api.get);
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
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createOwnerId, setCreateOwnerId] = useState("");
  const [createQuotaGb, setCreateQuotaGb] = useState("100");
  const [creating, setCreating] = useState(false);
  const [quotaTarget, setQuotaTarget] = useState<AdminSpace | null>(null);
  const [quotaGb, setQuotaGb] = useState("");
  const [savingQuota, setSavingQuota] = useState(false);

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

  const create = async () => {
    const quotaBytes = parseQuotaGb(createQuotaGb);
    if (!createName.trim() || !createOwnerId || !quotaBytes) {
      toast.error("请填写空间名称、拥有者和有效配额");
      return;
    }
    setCreating(true);
    try {
      await api.post("/api/admin/spaces", {
        name: createName.trim(),
        ownerId: createOwnerId,
        quotaBytes,
      });
      toast.success(`空间「${createName.trim()}」已创建`);
      setCreateOpen(false);
      setCreateName("");
      setCreateOwnerId("");
      setCreateQuotaGb("100");
      await mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建失败");
    } finally {
      setCreating(false);
    }
  };

  const saveQuota = async () => {
    if (!quotaTarget) return;
    const quotaBytes = parseQuotaGb(quotaGb);
    if (!quotaBytes) {
      toast.error("请输入不小于 1 GB 的配额");
      return;
    }
    setSavingQuota(true);
    try {
      await api.patch(`/api/admin/spaces/${quotaTarget.id}`, { quotaBytes });
      toast.success(`空间「${quotaTarget.name}」配额已更新`);
      setQuotaTarget(null);
      await mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "配额更新失败");
    } finally {
      setSavingQuota(false);
    }
  };

  const transferOptions = transferTarget
    ? users
        .filter((user) => user.id !== transferTarget.ownerId)
        .map((user) => ({ value: user.id, label: `${user.name}（${user.email}）` }))
    : [];
  const ownerOptions = users.map((user) => ({
    value: user.id,
    label: `${user.name}（${user.email}）`,
  }));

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
          <div className="flex flex-wrap items-center gap-2">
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
            <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="size-3.5" />
              新建空间
            </Button>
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
            description="管理员可在此创建团队空间并分配容量"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead className="border-b border-border bg-surface-muted/60 text-xs text-muted">
                <tr>
                  <th className="px-4 py-2.5 text-center font-medium">空间名称</th>
                  <th className="w-40 px-4 py-2.5 text-center font-medium">拥有者</th>
                  <th className="w-24 px-4 py-2.5 text-center font-medium">成员</th>
                  <th className="w-28 px-4 py-2.5 text-center font-medium">文件 / 文件夹</th>
                  <th className="w-44 px-4 py-2.5 text-center font-medium">已用 / 配额</th>
                  <th className="w-36 px-4 py-2.5 text-center font-medium">创建时间</th>
                  <th className="w-52 px-4 py-2.5 text-center font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {spaces.map((space) => {
                  const usedPercent = quotaPercent(space.usedBytes, space.quotaBytes);
                  return (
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
                      <td className="px-4 py-3 text-center text-xs">
                        <p className="tabular-nums text-muted">
                          {formatBytes(space.usedBytes)} / {formatBytes(space.quotaBytes)}
                        </p>
                        <div className="mx-auto mt-1.5 h-1.5 w-32 overflow-hidden rounded-full bg-surface-muted">
                          <div
                            className={`h-full rounded-full ${usedPercent >= 90 ? "bg-danger" : "bg-primary"}`}
                            style={{ width: `${usedPercent}%` }}
                          />
                        </div>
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
                              setQuotaTarget(space);
                              setQuotaGb(String(Math.max(1, Math.round(space.quotaBytes / GB))));
                            }}
                          >
                            <Gauge className="size-3.5" />
                            配额
                          </Button>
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
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="新建团队空间"
        description="仅管理员可以创建空间并分配容量"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button
              variant="primary"
              onClick={() => void create()}
              loading={creating}
              disabled={!createName.trim() || !createOwnerId || !parseQuotaGb(createQuotaGb)}
            >
              创建
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="空间名称"
            requiredMark
            placeholder="例如：研发部共享资料"
            value={createName}
            maxLength={60}
            onChange={(event) => setCreateName(event.target.value)}
            autoFocus
          />
          <Select
            label="空间拥有者"
            requiredMark
            value={createOwnerId}
            onChange={setCreateOwnerId}
            options={ownerOptions}
            placeholder="选择空间拥有者"
          />
          <Input
            label="空间配额（GB）"
            requiredMark
            type="number"
            min={1}
            step={1}
            value={createQuotaGb}
            onChange={(event) => setCreateQuotaGb(event.target.value)}
            hint="默认 100 GB，后续可随时调整"
          />
        </div>
      </Modal>

      <Modal
        open={Boolean(quotaTarget)}
        onClose={() => setQuotaTarget(null)}
        title="调整空间配额"
        description={`空间「${quotaTarget?.name ?? ""}」`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setQuotaTarget(null)}>
              取消
            </Button>
            <Button
              variant="primary"
              onClick={() => void saveQuota()}
              loading={savingQuota}
              disabled={!parseQuotaGb(quotaGb)}
            >
              保存
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="空间配额（GB）"
            requiredMark
            type="number"
            min={1}
            step={1}
            value={quotaGb}
            onChange={(event) => setQuotaGb(event.target.value)}
            autoFocus
          />
          <p className="text-xs text-muted">
            当前已用 {formatBytes(quotaTarget?.usedBytes ?? 0)}，配额不能低于已用空间。
          </p>
        </div>
      </Modal>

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
        <p className="text-sm text-foreground">确定要永久删除空间「{deleteTarget?.name}」吗？</p>
        <p className="mt-2 text-xs text-muted">
          空间内全部文件、文件夹、分享与收藏将一并清理，物理文件在无其他引用后删除，此操作不可撤销。
        </p>
      </Modal>
    </div>
  );
}
