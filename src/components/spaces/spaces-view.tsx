"use client";

import { ArrowRight, LogOut, Pencil, Trash2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, EmptyState, IconButton, Input, Modal, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import { Tooltip } from "@/components/ui/tooltip";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatBytes, quotaPercent } from "@/lib/format";
import { isSpaceManageRole, SPACE_ROLE_LABEL } from "@/lib/spaces";
import type { SpaceView } from "@/lib/types";
import { MembersDialog } from "./members-dialog";

export function SpacesView() {
  const toast = useToast();
  const router = useRouter();
  const { data, isLoading, error, mutate } = useSWR<{ spaces: SpaceView[] }>(
    "/api/spaces",
    api.get,
  );
  const spaces = data?.spaces ?? [];

  const [renameTarget, setRenameTarget] = useState<SpaceView | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [memberTarget, setMemberTarget] = useState<SpaceView | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SpaceView | null>(null);
  const [deleteConfirmName, setDeleteConfirmName] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [leaveTarget, setLeaveTarget] = useState<SpaceView | null>(null);
  const [leaving, setLeaving] = useState(false);

  const renameSpace = async () => {
    if (!renameTarget) return;
    const name = renameName.trim();
    if (!name) {
      toast.error("请输入空间名称");
      return;
    }
    setRenaming(true);
    try {
      await api.patch(`/api/spaces/${renameTarget.id}`, { name });
      toast.success("空间名称已更新");
      setRenameTarget(null);
      await mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "重命名失败");
    } finally {
      setRenaming(false);
    }
  };

  const deleteSpace = async () => {
    if (!deleteTarget || deleteConfirmName.trim() !== deleteTarget.name) return;
    setDeleting(true);
    try {
      await api.delete(`/api/spaces/${deleteTarget.id}`);
      toast.success(`空间「${deleteTarget.name}」已删除`);
      setDeleteTarget(null);
      setDeleteConfirmName("");
      await mutate();
      window.dispatchEvent(new Event("vaultcabin:storage-changed"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleting(false);
    }
  };

  const leaveSpace = async () => {
    if (!leaveTarget) return;
    setLeaving(true);
    try {
      await api.post(`/api/spaces/${leaveTarget.id}/leave`);
      toast.success(`已退出空间「${leaveTarget.name}」`);
      setLeaveTarget(null);
      await mutate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "退出空间失败");
    } finally {
      setLeaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4 lg:p-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">团队空间</h2>
        <p className="mt-0.5 text-sm text-muted">
          团队空间由管理员创建并分配容量；你可以进入空间协作，或管理自己负责的空间成员。
        </p>
      </div>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-36 w-full" />
          ))}
        </div>
      ) : error ? (
        <ErrorState onRetry={() => void mutate()} />
      ) : spaces.length === 0 ? (
        <div className="rounded-xl border border-border bg-surface">
          <EmptyState
            icon={<Users className="size-6" />}
            title="还没有团队空间"
            description="团队空间由管理员创建并分配容量，请联系管理员开通"
          />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {spaces.map((space) => {
            const canManage = isSpaceManageRole(space.role);
            const usedPercent = quotaPercent(space.usedBytes, space.quotaBytes);
            return (
              <div
                key={space.id}
                className="flex flex-col rounded-xl border border-border bg-surface p-4 transition-colors hover:border-primary/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                      <Users className="size-4.5" />
                    </div>
                    <Tooltip content={space.name} className="min-w-0 max-w-full">
                      <p className="min-w-0 truncate text-sm font-semibold text-foreground">
                        {space.name}
                      </p>
                    </Tooltip>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Badge tone={space.role === "viewer" ? "neutral" : "primary"}>
                      {SPACE_ROLE_LABEL[space.role]}
                    </Badge>
                    {space.role === "owner" ? (
                      <IconButton
                        label="删除空间"
                        className="text-muted hover:bg-danger-soft hover:text-danger"
                        onClick={() => {
                          setDeleteTarget(space);
                          setDeleteConfirmName("");
                        }}
                      >
                        <Trash2 className="size-4" />
                      </IconButton>
                    ) : null}
                  </div>
                </div>

                <div className="mt-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-muted">
                    <span>空间容量</span>
                    <span className="tabular-nums">
                      {formatBytes(space.usedBytes)} / {formatBytes(space.quotaBytes)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className={cn(
                        "h-full rounded-full transition-[width]",
                        usedPercent >= 90 ? "bg-danger" : "bg-primary",
                      )}
                      style={{ width: `${usedPercent}%` }}
                    />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => router.push(`/?space=${encodeURIComponent(space.id)}`)}
                  >
                    进入空间
                    <ArrowRight className="size-3.5" />
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setMemberTarget(space)}>
                    <Users className="size-3.5" />
                    成员
                  </Button>
                  {canManage ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setRenameTarget(space);
                        setRenameName(space.name);
                      }}
                    >
                      <Pencil className="size-3.5" />
                      重命名
                    </Button>
                  ) : null}
                  {space.role !== "owner" ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger hover:bg-danger-soft"
                      onClick={() => setLeaveTarget(space)}
                    >
                      <LogOut className="size-3.5" />
                      离开
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title="重命名空间"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenameTarget(null)}>
              取消
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="rename-space-form"
              loading={renaming}
              disabled={!renameName.trim()}
            >
              保存
            </Button>
          </>
        }
      >
        <form
          id="rename-space-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void renameSpace();
          }}
        >
          <Input
            label="空间名称"
            requiredMark
            value={renameName}
            maxLength={60}
            onChange={(event) => setRenameName(event.target.value)}
            autoFocus
          />
        </form>
      </Modal>

      <Modal
        open={Boolean(leaveTarget)}
        onClose={() => setLeaveTarget(null)}
        title="退出团队空间"
        footer={
          <>
            <Button variant="secondary" onClick={() => setLeaveTarget(null)}>
              取消
            </Button>
            <Button variant="danger" loading={leaving} onClick={() => void leaveSpace()}>
              退出空间
            </Button>
          </>
        }
      >
        <p className="text-sm text-foreground">确定要退出「{leaveTarget?.name}」吗？</p>
        <p className="mt-2 text-xs text-muted">
          退出后你将失去该空间的访问权限，在本空间创建的分享会同步失效；空间内文件不会被删除。
        </p>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="删除团队空间"
        description="此操作不可恢复，请谨慎确认"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              取消
            </Button>
            <Button
              variant="danger"
              type="submit"
              form="delete-space-form"
              loading={deleting}
              disabled={deleteConfirmName.trim() !== deleteTarget?.name}
            >
              永久删除
            </Button>
          </>
        }
      >
        <form
          id="delete-space-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void deleteSpace();
          }}
        >
          <div className="space-y-4">
            <div className="rounded-lg border border-danger/30 bg-danger-soft p-3 text-sm text-danger">
              <p className="font-medium">即将永久删除「{deleteTarget?.name}」</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
                <li>空间内全部文件和文件夹将被永久删除，不进入回收站</li>
                <li>相关分享链接、收藏与文件版本将一并清理</li>
                <li>此操作不可撤销</li>
              </ul>
            </div>
            <Input
              label="请输入空间名称以确认"
              placeholder={deleteTarget?.name}
              value={deleteConfirmName}
              onChange={(event) => setDeleteConfirmName(event.target.value)}
              autoFocus
            />
          </div>
        </form>
      </Modal>

      {memberTarget ? (
        <MembersDialog
          key={memberTarget.id}
          space={memberTarget}
          onClose={() => setMemberTarget(null)}
        />
      ) : null}
    </div>
  );
}
