"use client";

import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  UploadCloud,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { formatBytes, formatSpeed } from "@/lib/format";
import { IconButton } from "@/components/ui";
import { Tooltip } from "@/components/ui/tooltip";
import { useUpload, type UploadTask } from "./upload-manager";

export function UploadPanel() {
  const {
    tasks,
    pause,
    resume,
    cancel,
    retry,
    clearFinished,
    activeCount,
    totalProgress,
    panelOpen,
    setPanelOpen,
  } = useUpload();

  if (tasks.length === 0) return null;

  const finishedCount = tasks.filter((task) =>
    ["done", "error", "canceled"].includes(task.status),
  ).length;

  if (!panelOpen) {
    return (
      <button
        type="button"
        onClick={() => setPanelOpen(true)}
        className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm shadow-lg transition-colors hover:bg-surface-muted"
      >
        <UploadCloud className="size-4 text-primary" />
        <span>
          {activeCount > 0
            ? `上传中 ${activeCount} 个 · ${totalProgress}%`
            : `上传记录 ${finishedCount} 个`}
        </span>
        <ChevronUp className="size-4 text-muted" />
      </button>
    );
  }

  return (
    <aside
      className="fixed bottom-4 right-4 z-40 flex max-h-[70dvh] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl"
      aria-label="上传队列"
    >
      <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <UploadCloud className="size-4 text-primary" />
          <div>
            <p className="text-sm font-medium text-foreground">上传队列</p>
            <p className="text-xs text-muted">
              {activeCount > 0 ? `进行中 ${activeCount} 个 · ${totalProgress}%` : "全部处理完成"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-0.5">
          {finishedCount > 0 && activeCount === 0 ? (
            <button
              type="button"
              className="px-2 text-xs text-muted hover:text-foreground"
              onClick={clearFinished}
            >
              清除记录
            </button>
          ) : null}
          <IconButton label="收起上传面板" onClick={() => setPanelOpen(false)}>
            <ChevronDown className="size-4" />
          </IconButton>
        </div>
      </header>

      <div className="thin-scrollbar flex-1 divide-y divide-border overflow-y-auto">
        {tasks.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            onPause={() => pause(task.id)}
            onResume={() => resume(task.id)}
            onCancel={() => cancel(task.id)}
            onRetry={() => retry(task.id)}
          />
        ))}
      </div>
    </aside>
  );
}

function TaskRow({
  task,
  onPause,
  onResume,
  onCancel,
  onRetry,
}: {
  task: UploadTask;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onRetry: () => void;
}) {
  const statusText = {
    waiting: "等待上传",
    hashing: `计算校验值 ${task.progress}%`,
    uploading: `${formatBytes(task.uploadedBytes)} / ${formatBytes(task.file.size)} · ${formatSpeed(task.speed)}`,
    paused: "已暂停",
    done: task.instant ? "秒传完成" : "上传完成",
    error: task.error ?? "上传失败",
    canceled: "已取消",
  }[task.status];

  const progress = task.status === "hashing" ? Math.max(2, task.progress) : task.progress;

  return (
    <div className="px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <Tooltip content={task.file.name} className="flex w-full min-w-0">
            <p className="truncate text-sm font-medium text-foreground">
              {task.file.name}
            </p>
          </Tooltip>
          <Tooltip content={statusText} className="flex w-full min-w-0" multiline>
            <p
              className={cn(
                "mt-0.5 truncate text-xs",
                task.status === "error" ? "text-danger" : "text-muted",
              )}
            >
              {statusText}
            </p>
          </Tooltip>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {task.status === "hashing" || task.status === "waiting" ? (
            <IconButton label="取消上传" onClick={onCancel} className="size-8">
              <X className="size-4" />
            </IconButton>
          ) : null}
          {task.status === "uploading" ? (
            <>
              <IconButton label="暂停上传" onClick={onPause} className="size-8">
                <Pause className="size-4" />
              </IconButton>
              <IconButton label="取消上传" onClick={onCancel} className="size-8">
                <X className="size-4" />
              </IconButton>
            </>
          ) : null}
          {task.status === "paused" ? (
            <>
              <IconButton label="继续上传" onClick={onResume} className="size-8">
                <Play className="size-4" />
              </IconButton>
              <IconButton label="取消上传" onClick={onCancel} className="size-8">
                <X className="size-4" />
              </IconButton>
            </>
          ) : null}
          {task.status === "error" || task.status === "canceled" ? (
            <>
              <IconButton label="重试上传" onClick={onRetry} className="size-8">
                <RotateCcw className="size-4" />
              </IconButton>
              <IconButton label="移除记录" onClick={onCancel} className="size-8">
                <X className="size-4" />
              </IconButton>
            </>
          ) : null}
          {task.status === "done" ? (
            <CheckCircle2 className="size-4 text-success" aria-label="上传完成" />
          ) : null}
          {task.status === "error" ? (
            <AlertCircle className="size-4 text-danger" aria-label="上传失败" />
          ) : null}
        </div>
      </div>

      {task.status !== "done" && task.status !== "canceled" ? (
        <div
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-muted"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${task.file.name} 上传进度`}
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-300",
              task.status === "error" ? "bg-danger" : "bg-primary",
            )}
            style={{ width: `${Math.min(100, Math.max(2, progress))}%` }}
          />
        </div>
      ) : null}

      {task.status === "hashing" ? (
        <p className="mt-1 flex items-center gap-1 text-[11px] text-muted">
          <Loader2 className="size-3 animate-spin" /> 正在计算文件指纹，用于秒传校验
        </p>
      ) : null}
    </div>
  );
}