"use client";

import { FileIcon } from "@/components/files/file-icon";
import { Badge, Button, EmptyState, Modal, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import { SelectMenu } from "@/components/ui/select-menu";
import { Tooltip } from "@/components/ui/tooltip";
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
  const { data: spacesData } = useSWR<{ spaces: SpaceView[] }>("/api/spaces", api.get);
  const spaces = spacesData?.spaces ?? [];
  const currentSpace = spaceId ? spaces.find((space) => space.id === spaceId) : null;
  const canWrite = !spaceId || (currentSpace ? isSpaceWriteRole(currentSpace.role) : false);
  const trashKey = spaceId
    ? `/api/trash?spaceId=${encodeURIComponent(spaceId)}`
    : "/api/trash";
  const { data, isLoading, error, mutate } = useSWR<{ items: TrashItem[] }>(trashKey, api.get);
  const [confirmPurge, setConfirmPurge] = useState<TrashItem | null>(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const handler = () => void mutate();
    window.addEventListener("vaultcabin:uploaded", handler);
    return () => window.removeEventListener("vaultcabin:uploaded", handler);
  }, [mutate]);

  const items = data?.items ?? [];

  const restore = async (item: TrashItem) => {
    setBusy(true);
    try {
      await api.post("/api/trash/restore", { type: item.kind, id: item.id });
      toast.success(`「${item.name}」已恢复`);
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
      await api.delete(trashKey);
      toast.success("回收站已清空");
      setConfirmEmpty(false);
      void mutate();
      window.dispatchEvent(new Event("vaultcabin:storage-changed"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "清空失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 lg:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">回收站</h2>
          <p className="mt-0.5 text-sm text-muted">
            删除的文件会保留在这里，恢复后可回到原位置；永久删除将释放存储空间。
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
            setConfirmEmpty(false);
            setConfirmPurge(null);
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
        <div className="overflow-hidden rounded-xl border border-border bg-surface">
          <table className="w-full table-fixed text-sm">
            <thead className="border-b border-border bg-surface-muted/60 text-xs text-muted">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">名称</th>
                <th className="hidden w-24 px-4 py-2.5 text-center font-medium sm:table-cell">大小</th>
                <th className="hidden w-40 px-4 py-2.5 text-center font-medium md:table-cell">删除时间</th>
                <th className="w-44 px-4 py-2.5 text-center font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((item) => (
                <tr key={`${item.kind}-${item.id}`} className="hover:bg-surface-muted/50">
                  <td className="px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <FileIcon
                        name={item.name}
                        mimeType={item.mimeType}
                        kind={item.kind}
                        className="size-5 shrink-0"
                      />
                      <Tooltip content={item.name} className="min-w-0 max-w-full">
                        <span className="truncate text-foreground">{item.name}</span>
                      </Tooltip>
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 text-center text-xs tabular-nums text-muted sm:table-cell">
                    {item.kind === "file" ? formatBytes(item.size) : "-"}
                  </td>
                  <td className="hidden px-4 py-3 text-center text-xs text-muted md:table-cell">
                    {formatDate(item.deletedAt)}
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
          共 {items.length} 项，此操作不可恢复，且会释放对应存储空间。
        </p>
      </Modal>
    </div>
  );
}