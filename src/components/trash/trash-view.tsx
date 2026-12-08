"use client";

import { FileIcon } from "@/components/files/file-icon";
import { Badge, Button, EmptyState, Modal, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import { SelectMenu } from "@/components/ui/select-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { PathTooltipContent } from "@/components/ui/path-tooltip-content";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";
import { isSpaceWriteRole, SPACE_ROLE_LABEL } from "@/lib/spaces";
import type { SpaceView, TrashItem } from "@/lib/types";
import { RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import useSWR from "swr";

export function TrashView() {
  const toast = useToast();
  const [spaceId, setSpaceId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const { data: spacesData } = useSWR<{ spaces: SpaceView[] }>("/api/spaces", api.get);
  const spaces = spacesData?.spaces ?? [];
  const currentSpace = spaceId ? spaces.find((space) => space.id === spaceId) : null;
  const canWrite = !spaceId || (currentSpace ? isSpaceWriteRole(currentSpace.role) : false);
  const trashBaseKey = spaceId
    ? `/api/trash?spaceId=${encodeURIComponent(spaceId)}`
    : "/api/trash";
  const trashKey = `${trashBaseKey}${trashBaseKey.includes("?") ? "&" : "?"}page=${page}&pageSize=${pageSize}`;
  const { data, isLoading, error, mutate } = useSWR<{
    items: TrashItem[];
    total: number;
    page: number;
    pageSize: number;
    retentionDays: number;
  }>(trashKey, api.get);
  const [confirmPurge, setConfirmPurge] = useState<TrashItem | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [confirmBatchPurge, setConfirmBatchPurge] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const handler = () => void mutate();
    window.addEventListener("vaultcabin:uploaded", handler);
    return () => window.removeEventListener("vaultcabin:uploaded", handler);
  }, [mutate]);

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const retentionDays = data?.retentionDays ?? 30;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const itemKey = (item: TrashItem) => `${item.kind}:${item.id}`;
  const selectedItems = items.filter((item) => selected.has(itemKey(item)));
  const allSelected = items.length > 0 && selectedItems.length === items.length;

  const toggleSelect = (item: TrashItem) => {
    setSelected((previous) => {
      const next = new Set(previous);
      const key = itemKey(item);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelected(allSelected ? new Set() : new Set(items.map((item) => itemKey(item))));
  };

  const restore = async (item: TrashItem) => {
    setBusy(true);
    try {
      await api.post("/api/trash/restore", { type: item.kind, id: item.id });
      toast.success(`「${item.name}」已恢复`);
      setSelected(new Set());
      setPage(1);
      void mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "恢复失败");
    } finally {
      setBusy(false);
    }
  };

  const purge = async () => {
    if (!confirmPurge) return;
    setBusy(true);
    try {
      await api.delete(`/api/trash/${confirmPurge.kind}/${confirmPurge.id}`);
      toast.success("已永久删除");
      setConfirmPurge(null);
      setSelected(new Set());
      setPage(1);
      void mutate();
      window.dispatchEvent(new Event("vaultcabin:storage-changed"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setBusy(false);
    }
  };

  const emptyTrash = async () => {
    setBusy(true);
    try {
      await api.delete(trashBaseKey);
      toast.success("回收站已清空");
      setConfirmEmpty(false);
      setSelected(new Set());
      setPage(1);
      void mutate();
      window.dispatchEvent(new Event("vaultcabin:storage-changed"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "清空失败");
    } finally {
      setBusy(false);
    }
  };

  const runBatch = async (action: "restore" | "purge") => {
    if (selectedItems.length === 0) return;
    setBusy(true);
    try {
      const result = await api.post<{ done: number; failed: Array<{ message: string }> }>(
        "/api/trash/batch",
        {
          action,
          items: selectedItems.map((item) => ({ type: item.kind, id: item.id })),
        },
      );
      const label = action === "restore" ? "恢复" : "永久删除";
      if (result.failed.length === 0) {
        toast.success(`已${label} ${result.done} 项`);
      } else {
        toast.error(
          `已${label} ${result.done} 项，失败 ${result.failed.length} 项：${result.failed[0]?.message ?? "请重试"}`,
        );
      }
      setSelected(new Set());
      setConfirmBatchPurge(false);
      setPage(1);
      if (action === "purge") {
        window.dispatchEvent(new Event("vaultcabin:storage-changed"));
      }
      void mutate();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : `${action === "restore" ? "恢复" : "删除"}失败`,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 lg:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">回收站</h2>
          <p className="mt-0.5 text-sm text-muted">
            删除的文件会保留在这里，{retentionDays} 天后自动清理；恢复后可回到原位置，永久删除将立即释放存储空间。
          </p>
        </div>
        {items.length > 0 ? (
          <Button
            variant="danger"
            size="sm"
            onClick={() => setConfirmEmpty(true)}
            disabled={!canWrite}
          >
            <Trash2 className="size-4" />
            清空回收站
          </Button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SelectMenu
          ariaLabel="切换回收站空间"
          value={spaceId ?? ""}
          onChange={(value) => {
            setSpaceId(value || null);
            setPage(1);
            setConfirmEmpty(false);
            setConfirmPurge(null);
            setSelected(new Set());
          }}
          options={[
            { value: "", label: "个人空间" },
            ...spaces.map((space) => ({
              value: space.id,
              label: `${space.name}（${SPACE_ROLE_LABEL[space.role]}）`,
            })),
          ]}
          className="h-9 min-w-40"
        />
        {currentSpace ? (
          <Badge tone="primary">{SPACE_ROLE_LABEL[currentSpace.role]}</Badge>
        ) : null}
        {currentSpace && !canWrite ? (
          <span className="text-xs text-muted">当前角色为只读，仅可查看回收站</span>
        ) : null}
      </div>

      {items.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2">
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={toggleSelectAll}
              aria-label="全选回收站内容"
              className="accent-[var(--primary)]"
            />
            全选
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted">已选 {selectedItems.length} 项</span>
            <Button
              variant="secondary"
              size="sm"
              disabled={!canWrite || busy || selectedItems.length === 0}
              onClick={() => void runBatch("restore")}
            >
              <RotateCcw className="size-3.5" />
              批量恢复
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-danger hover:bg-danger-soft"
              disabled={!canWrite || busy || selectedItems.length === 0}
              onClick={() => setConfirmBatchPurge(true)}
            >
              <Trash2 className="size-3.5" />
              批量永久删除
            </Button>
          </div>
        </div>
      ) : null}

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
            icon={<Trash2 className="size-6" />}
            title="回收站是空的"
            description="删除的文件和文件夹会出现在这里"
          />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[880px] table-fixed text-sm">
            <thead className="border-b border-border bg-surface-muted/60 text-xs text-muted">
              <tr>
                <th className="w-10 px-2 py-2.5 text-center font-medium">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    aria-label="全选回收站内容"
                    className="accent-[var(--primary)]"
                  />
                </th>
                <th className="px-4 py-2.5 text-left font-medium">名称</th>
                <th className="hidden w-24 px-4 py-2.5 text-center font-medium sm:table-cell">大小</th>
                <th className="hidden w-40 px-4 py-2.5 text-center font-medium md:table-cell">删除时间</th>
                <th className="hidden w-40 px-4 py-2.5 text-center font-medium lg:table-cell">保留时间</th>
                <th className="w-40 px-4 py-2.5 text-center font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((item) => (
                <tr key={`${item.kind}-${item.id}`} className="hover:bg-surface-muted/50">
                  <td className="px-2 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={selected.has(itemKey(item))}
                      onChange={() => toggleSelect(item)}
                      aria-label={`选择 ${item.name}`}
                      className="accent-[var(--primary)]"
                    />
                  </td>
                  <td className="px-4 py-3">
                    <Tooltip
                      content={
                        <PathTooltipContent
                          path={
                            item.originalPath !== "根目录"
                              ? `${item.originalPath}\\${item.name}`
                              : item.name
                          }
                        />
                      }
                      multiline
                      align="left"
                      matchWidth
                      fitViewport
                      className="flex w-full min-w-0"
                    >
                      <div className="flex w-full min-w-0 items-center gap-3">
                        <FileIcon
                          name={item.name}
                          mimeType={item.mimeType}
                          kind={item.kind}
                          className="size-5 shrink-0"
                        />
                        <span className="truncate text-foreground">{item.name}</span>
                      </div>
                    </Tooltip>
                  </td>
                  <td className="hidden px-4 py-3 text-center text-xs tabular-nums text-muted sm:table-cell">
                    {item.kind === "file" ? formatBytes(item.size) : "-"}
                  </td>
                  <td className="hidden whitespace-nowrap px-4 py-3 text-center text-xs text-muted md:table-cell">
                    {formatDate(item.deletedAt)}
                  </td>
                  <td className="hidden whitespace-nowrap px-4 py-3 text-center text-xs text-muted lg:table-cell">
                    {formatDate(item.purgeAt)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy || !canWrite}
                        onClick={() => void restore(item)}
                      >
                        <RotateCcw className="size-3.5" />
                        恢复
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-danger hover:bg-danger-soft"
                        disabled={busy || !canWrite}
                        onClick={() => setConfirmPurge(item)}
                      >
                        永久删除
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted">
            <span>
              第 {data?.page ?? page} / {totalPages} 页，共 {total} 项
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
        </div>
      )}

      <Modal
        open={Boolean(confirmPurge)}
        onClose={() => setConfirmPurge(null)}
        title="永久删除"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmPurge(null)}>
              取消
            </Button>
            <Button variant="danger" loading={busy} onClick={purge}>
              永久删除
            </Button>
          </>
        }
      >
        <p className="text-sm text-foreground">
          确定要永久删除「{confirmPurge?.name}」吗？
        </p>
        <p className="mt-2 text-xs text-danger">此操作不可恢复，文件占用的存储空间将被释放。</p>
      </Modal>

      <Modal
        open={confirmBatchPurge}
        onClose={() => setConfirmBatchPurge(false)}
        title="批量永久删除"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmBatchPurge(false)}>
              取消
            </Button>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => void runBatch("purge")}
            >
              确认删除
            </Button>
          </>
        }
      >
        <p className="text-sm text-foreground">
          确定永久删除已选的 {selectedItems.length} 项吗？
        </p>
        <p className="mt-2 text-xs text-danger">
          此操作不可恢复，选中内容占用的存储空间将被释放。
        </p>
      </Modal>

      <Modal
        open={confirmEmpty}
        onClose={() => setConfirmEmpty(false)}
        title="清空回收站"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmEmpty(false)}>
              取消
            </Button>
            <Button variant="danger" loading={busy} onClick={emptyTrash}>
              确认清空
            </Button>
          </>
        }
      >
        <p className="text-sm text-foreground">确定要清空回收站中的全部内容吗？</p>
        <p className="mt-2 text-xs text-danger">
          共 {total} 项，此操作不可恢复，且会释放对应存储空间。
        </p>
      </Modal>
    </div>
  );
}