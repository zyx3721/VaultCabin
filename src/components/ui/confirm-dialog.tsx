"use client";

import { Modal } from "@/components/ui";
import { cn } from "@/lib/cn";

export function ConfirmDialog({
  open,
  title,
  message,
  description,
  confirmText = "确定",
  cancelText = "取消",
  tone = "primary",
  loading = false,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  message?: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  tone?: "primary" | "danger";
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}) {
  return (
    <Modal
      open={open}
      onClose={loading ? () => undefined : onCancel}
      title={title}
      size="sm"
      footer={
        <>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="inline-flex h-10 items-center justify-center rounded-lg border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted disabled:opacity-50"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={cn(
              "inline-flex h-10 items-center justify-center rounded-lg px-4 text-sm font-medium text-white shadow-sm transition-colors disabled:opacity-60",
              tone === "danger"
                ? "bg-danger hover:bg-danger-hover"
                : "bg-primary hover:bg-primary-hover",
            )}
          >
            {loading ? "处理中…" : confirmText}
          </button>
        </>
      }
    >
      <p className="text-sm leading-relaxed text-foreground">{message ?? title}</p>
      {description ? (
        <p className="mt-1.5 text-sm leading-relaxed text-muted">{description}</p>
      ) : null}
      {children}
    </Modal>
  );
}
