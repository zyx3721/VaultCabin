"use client";

import { Bell, CheckCheck, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Tooltip } from "@/components/ui/tooltip";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { NotificationItem } from "@/lib/types";

export function NotificationCenter() {
  const router = useRouter();
  const toast = useToast();
  const { data, mutate } = useSWR<{ items: NotificationItem[]; unread: number }>(
    "/api/notifications?limit=50",
    api.get,
    { refreshInterval: 30000 },
  );
  const [open, setOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const unread = data?.unread ?? 0;
  const items = data?.items ?? [];

  const togglePanel = () => {
    setOpen((value) => !value);
    void mutate();
  };

  const markAll = async () => {
    await api.post("/api/notifications/read-all");
    void mutate();
  };

  const clearAll = async () => {
    setClearing(true);
    try {
      await api.delete("/api/notifications");
      setClearOpen(false);
      await mutate();
      toast.success("通知已清空");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "清空通知失败");
    } finally {
      setClearing(false);
    }
  };

  const openItem = async (item: NotificationItem) => {
    if (!item.read) {
      await api.post(`/api/notifications/${item.id}/read`).catch(() => undefined);
    }
    setOpen(false);
    if (item.link) router.push(item.link);
    else void mutate();
  };

  const removeItem = async (item: NotificationItem) => {
    try {
      await api.delete(`/api/notifications/${item.id}`);
      await mutate();
      toast.success("通知已删除");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除通知失败");
    }
  };

  return (
    <div className="relative" ref={ref}>
      <Tooltip content={unread > 0 ? `通知（${unread} 条未读）` : "通知"}>
        <button
          type="button"
          aria-label={unread > 0 ? `通知，${unread} 条未读` : "通知"}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={togglePanel}
          className="relative inline-flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
        >
          <Bell className="size-4" />
          {unread > 0 ? (
            <span className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          ) : null}
        </button>
      </Tooltip>

      {open ? (
        <div className="absolute right-0 z-40 mt-2 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-sm font-medium text-foreground">通知</span>
            <div className="flex items-center gap-2.5">
              {unread > 0 ? (
                <button
                  type="button"
                  onClick={() => void markAll()}
                  className="flex items-center gap-1 text-xs text-primary hover:underline"
                >
                  <CheckCheck className="size-3.5" />
                  全部已读
                </button>
              ) : null}
              {items.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setClearOpen(true)}
                  className="flex items-center gap-1 text-xs text-danger hover:underline"
                >
                  <Trash2 className="size-3.5" />
                  清空
                </button>
              ) : null}
            </div>
          </div>

          <div className="thin-scrollbar max-h-80 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted">暂无通知</p>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  className={cn(
                    "group relative border-b border-border last:border-0",
                    item.read ? "" : "bg-primary-soft/40",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => void openItem(item)}
                    className="flex w-full items-start gap-2 py-2.5 pl-3 pr-9 text-left transition-colors hover:bg-surface-muted/60"
                  >
                    <span
                      className={cn(
                        "mt-1.5 size-2 shrink-0 rounded-full",
                        item.read ? "bg-transparent" : "bg-primary",
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                        {item.body}
                      </span>
                      <span className="mt-1 block text-[11px] text-muted">
                        {formatDate(item.createdAt)}
                      </span>
                    </span>
                  </button>
                  <div className="absolute right-1.5 top-1.5">
                    <Tooltip content="删除通知">
                      <button
                        type="button"
                        aria-label={`删除通知 ${item.title}`}
                        onClick={() => void removeItem(item)}
                        className="rounded-md p-1 text-muted opacity-0 transition-opacity hover:bg-surface-muted hover:text-danger focus:opacity-100 group-hover:opacity-100"
                      >
                        <X className="size-3.5" />
                      </button>
                    </Tooltip>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={clearOpen}
        title="清空通知"
        message="确认要清空当前所有通知吗？"
        description="清空后所有通知将被永久删除，无法恢复。"
        confirmText="清空通知"
        tone="danger"
        loading={clearing}
        onConfirm={() => void clearAll()}
        onCancel={() => setClearOpen(false)}
      />
    </div>
  );
}