"use client";

import {
  Copy,
  Download,
  Eye,
  FolderInput,
  History,
  MoreHorizontal,
  Pencil,
  PenLine,
  Share2,
  Star,
  StarOff,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/cn";
import { isEditableFile, isOfficeFile } from "@/lib/format";
import type { ItemView } from "@/lib/types";

export type ItemMenuActions = {
  onPreview: () => void;
  onEdit: () => void;
  onVersions: () => void;
  onDownload: () => void;
  onShare: () => void;
  onRename: () => void;
  onCopy: () => void;
  onMove: () => void;
  onDelete: () => void;
  onToggleStar: () => void;
};

export function ItemMenuContent({
  item,
  actions,
  readOnly = false,
  className,
}: {
  item: ItemView;
  actions: ItemMenuActions;
  readOnly?: boolean;
  className?: string;
}) {
  return (
    <div
      role="menu"
      className={cn(
        "w-44 overflow-hidden rounded-xl border border-border bg-surface py-1 shadow-lg",
        className,
      )}
      onClick={(event) => event.stopPropagation()}
    >
      {item.kind === "file" ? (
        <MenuItem icon={<Eye className="size-4" />} label="预览" onClick={actions.onPreview} />
      ) : null}
      {item.kind === "file" &&
      !readOnly &&
      (isEditableFile(item.name, item.mimeType) || isOfficeFile(item.name, item.mimeType)) ? (
        <MenuItem icon={<PenLine className="size-4" />} label="编辑" onClick={actions.onEdit} />
      ) : null}
      {item.kind === "file" && !readOnly ? (
        <MenuItem
          icon={<History className="size-4" />}
          label="版本历史"
          onClick={actions.onVersions}
        />
      ) : null}
      <MenuItem
        icon={<Download className="size-4" />}
        label="下载"
        onClick={actions.onDownload}
      />
      <MenuItem
        icon={item.starred ? <StarOff className="size-4" /> : <Star className="size-4" />}
        label={item.starred ? "取消收藏" : "收藏"}
        onClick={actions.onToggleStar}
      />
      {readOnly ? null : (
        <>
          <MenuItem icon={<Share2 className="size-4" />} label="分享" onClick={actions.onShare} />
          <MenuItem icon={<Pencil className="size-4" />} label="重命名" onClick={actions.onRename} />
          <MenuItem icon={<Copy className="size-4" />} label="复制" onClick={actions.onCopy} />
          <MenuItem icon={<FolderInput className="size-4" />} label="移动" onClick={actions.onMove} />
          <div className="my-1 border-t border-border" />
          <MenuItem
            icon={<Trash2 className="size-4" />}
            label="删除"
            danger
            onClick={actions.onDelete}
          />
        </>
      )}
    </div>
  );
}

export function ItemMenuButton({
  item,
  actions,
  readOnly = false,
}: {
  item: ItemView;
  actions: ItemMenuActions;
  readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const close = () => setOpen(false);
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;

    const menuWidth = 176;
    const estimatedHeight = 348;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow < estimatedHeight + 8
        ? Math.max(8, rect.top - estimatedHeight - 4)
        : rect.bottom + 4;
    const left = Math.min(
      Math.max(8, rect.right - menuWidth),
      window.innerWidth - menuWidth - 8,
    );

    setPosition({ top, left });
    setOpen(true);
  };

  const wrapped = Object.fromEntries(
    Object.entries(actions).map(([key, action]) => [
      key,
      () => {
        setOpen(false);
        action();
      },
    ]),
  ) as ItemMenuActions;

  return (
    <div className="inline-flex" onClick={(event) => event.stopPropagation()}>
      <Tooltip content="更多操作">
        <button
          ref={buttonRef}
          type="button"
          aria-label={`${item.name} 的更多操作`}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={toggle}
          className="inline-flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
        >
          <MoreHorizontal className="size-4" />
        </button>
      </Tooltip>

      {open && position
        ? createPortal(
            <div
              ref={menuRef}
              style={{ position: "fixed", top: position.top, left: position.left, zIndex: 70 }}
            >
              <ItemMenuContent item={item} actions={wrapped} readOnly={readOnly} />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function MenuItem({
  icon,
  label,
  onClick,
  danger,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className={cn(
        "flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors",
        danger ? "text-danger hover:bg-danger-soft" : "text-foreground hover:bg-surface-muted",
      )}
    >
      <span className={danger ? "text-danger" : "text-muted"}>{icon}</span>
      {label}
    </button>
  );
}