"use client";

import { ChevronDown, ChevronRight, Folder, FolderRoot } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { Button, Modal, Spinner } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { FolderChild } from "@/lib/types";

export type MoveTarget = { id: string; kind: "file" | "folder"; name: string };

export function MoveDialog({
  targets,
  spaceId,
  mode = "move",
  onClose,
  onMoved,
}: {
  targets: MoveTarget[];
  spaceId: string | null;
  mode?: "move" | "copy";
  onClose: () => void;
  onMoved: () => void;
}) {
  const toast = useToast();
  const [children, setChildren] = useState<Record<string, FolderChild[]>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const treeQuery = spaceId ? `?spaceId=${encodeURIComponent(spaceId)}` : "";
  const { data: rootData } = useSWR<{ folders: FolderChild[] }>(
    `/api/folders/tree${treeQuery}`,
    api.get,
  );

  const loadChildren = async (parentId: string | null) => {
    const key = parentId ?? "root";
    const params = new URLSearchParams();
    if (parentId) params.set("parentId", parentId);
    if (spaceId) params.set("spaceId", spaceId);
    const query = params.toString();
    const data = await api.get<{ folders: FolderChild[] }>(
      `/api/folders/tree${query ? `?${query}` : ""}`,
    );
    setChildren((previous) => ({ ...previous, [key]: data.folders }));
  };

  const toggle = (folder: FolderChild) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(folder.id)) next.delete(folder.id);
      else next.add(folder.id);
      return next;
    });
    if (!children[folder.id]) void loadChildren(folder.id);
  };

  const submit = async () => {
    if (targets.length === 0) return;
    setSubmitting(true);
    try {
      const suffix = spaceId ? `?spaceId=${encodeURIComponent(spaceId)}` : "";
      if (mode === "copy") {
        await api.post("/api/files/batch", {
          action: "copy",
          fileIds: targets.filter((target) => target.kind === "file").map((target) => target.id),
          folderIds: targets
            .filter((target) => target.kind === "folder")
            .map((target) => target.id),
          targetFolderId: selected,
          spaceId,
        });
      } else if (targets.length === 1) {
        const target = targets[0];
        if (target.kind === "file") {
          await api.patch(`/api/files/${target.id}${suffix}`, { folderId: selected });
        } else {
          await api.patch(`/api/folders/${target.id}${suffix}`, { parentId: selected });
        }
      } else {
        await api.post("/api/files/batch", {
          action: "move",
          fileIds: targets.filter((target) => target.kind === "file").map((target) => target.id),
          folderIds: targets
            .filter((target) => target.kind === "folder")
            .map((target) => target.id),
          targetFolderId: selected,
          spaceId,
        });
      }

      const action = mode === "copy" ? "复制" : "移动";
      toast.success(
        targets.length === 1 ? `${action}完成` : `已${action} ${targets.length} 项`,
      );
      onMoved();
      onClose();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : mode === "copy" ? "复制失败" : "移动失败",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const renderLevel = (parentId: string | null, depth: number): React.ReactNode => {
    const key = parentId ?? "root";
    const list = parentId === null ? rootData?.folders : children[key];

    if (list === undefined) {
      return (
        <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted">
          <Spinner className="size-3" />
          加载中…
        </div>
      );
    }

    return list.map((folder) => {
      const open = expanded.has(folder.id);
      const active = selected === folder.id;
      return (
        <div key={folder.id}>
          <div
            className={cn(
              "flex items-center rounded-lg",
              active ? "bg-primary-soft" : "hover:bg-surface-muted",
            )}
            style={{ paddingLeft: `${depth * 16}px` }}
          >
            <button
              type="button"
              onClick={() => toggle(folder)}
              aria-label={open ? "收起" : "展开"}
              className="flex size-7 shrink-0 items-center justify-center text-muted"
            >
              {folder.hasChildren ? (
                open ? (
                  <ChevronDown className="size-3.5" />
                ) : (
                  <ChevronRight className="size-3.5" />
                )
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => setSelected(folder.id)}
              className={cn(
                "flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-left text-sm",
                active ? "text-primary" : "text-foreground",
              )}
            >
              <Folder className="size-4 shrink-0 text-primary" />
              <span className="truncate">{folder.name}</span>
            </button>
          </div>
          {open ? renderLevel(folder.id, depth + 1) : null}
        </div>
      );
    });
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={
        mode === "copy"
          ? targets.length === 1
            ? "复制"
            : "批量复制"
          : targets.length === 1
            ? "移动"
            : "批量移动"
      }
      description={
        targets.length === 1
          ? `将「${targets[0].name}」${mode === "copy" ? "复制" : "移动"}到目标文件夹`
          : `将选中的 ${targets.length} 项${mode === "copy" ? "复制" : "移动"}到目标文件夹`
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" onClick={submit} loading={submitting}>
            {mode === "copy" ? "复制到此处" : "移动到此处"}
          </Button>
        </>
      }
    >
      <div className="thin-scrollbar max-h-[50dvh] space-y-1 overflow-y-auto">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className={cn(
            "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors",
            selected === null
              ? "bg-primary-soft text-primary"
              : "text-foreground hover:bg-surface-muted",
          )}
        >
          <FolderRoot className="size-4 text-primary" />
          根目录
        </button>
        {renderLevel(null, 0)}
      </div>
    </Modal>
  );
}