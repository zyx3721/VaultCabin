"use client";

import {
  ArrowLeft,
  ChevronRight,
  Cloud,
  Download,
  Folder,
  FolderOpen,
  Link2Off,
  Lock,
} from "lucide-react";
import { useCallback, useState, useSyncExternalStore } from "react";
import useSWR from "swr";
import { FileIcon } from "@/components/files/file-icon";
import { PreviewModal } from "@/components/files/preview-modal";
import { Button, Input, Spinner } from "@/components/ui";
import { Tooltip } from "@/components/ui/tooltip";
import { api, ApiError } from "@/lib/api";
import { formatBytes, formatDate, isPreviewable } from "@/lib/format";
import type { FileView, PublicShare } from "@/lib/types";

type SharedItem = {
  kind: "folder" | "file";
  id: string;
  name: string;
  size: number | null;
  mimeType: string | null;
};

type FolderResponse = { folderId: string | null; items: SharedItem[] };

type StoredShareAccess = { accessToken: string; expiresAt: string };

const SHARE_ACCESS_EVENT = "vaultcabin:share-access-changed";

function shareAccessStorageKey(token: string): string {
  return `vaultcabin:share-access:${token}`;
}

function readStoredShareAccess(token: string): string | null {
  try {
    const raw = window.sessionStorage.getItem(shareAccessStorageKey(token));
    if (!raw) return null;
    const stored = JSON.parse(raw) as Partial<StoredShareAccess>;
    if (
      typeof stored.accessToken === "string" &&
      typeof stored.expiresAt === "string" &&
      new Date(stored.expiresAt).getTime() > Date.now()
    ) {
      return stored.accessToken;
    }
  } catch {
    // 存储被禁用或内容损坏时按未验证处理。
  }
  return null;
}

function subscribeShareAccess(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(SHARE_ACCESS_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(SHARE_ACCESS_EVENT, callback);
  };
}

export function PublicShareView({ token }: { token: string }) {
  const { data: share, error, isLoading } = useSWR<PublicShare>(
    `/api/share/${token}`,
    api.get,
    { revalidateOnFocus: false, revalidateOnReconnect: false },
  );

  const [memoryToken, setMemoryToken] = useState<string | null>(null);
  const getStoredToken = useCallback(() => readStoredShareAccess(token), [token]);
  const storedToken = useSyncExternalStore(
    subscribeShareAccess,
    getStoredToken,
    () => null,
  );
  const accessToken = memoryToken ?? storedToken;

  const [password, setPassword] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [currentFolder, setCurrentFolder] = useState<string | null>(null);
  const [history, setHistory] = useState<(string | null)[]>([]);
  const [previewItem, setPreviewItem] = useState<SharedItem | null>(null);

  const unlocked = Boolean(share) && (!share?.needPassword || Boolean(accessToken));

  const folderQuery = currentFolder
    ? `&folderId=${encodeURIComponent(currentFolder)}`
    : "";
  const {
    data: folderData,
    error: folderError,
    isLoading: folderLoading,
  } = useSWR<FolderResponse>(
    share && unlocked && share.kind === "folder"
      ? `/api/share/${token}/items?root=1${folderQuery}${
          accessToken ? `&accessToken=${encodeURIComponent(accessToken)}` : ""
        }`
      : null,
    api.get,
  );

  const clearAccess = () => {
    setMemoryToken(null);
    try {
      window.sessionStorage.removeItem(shareAccessStorageKey(token));
      window.dispatchEvent(new Event(SHARE_ACCESS_EVENT));
    } catch {
      // 存储不可用时只需清理内存状态。
    }
  };

  const verify = async () => {
    setVerifying(true);
    setVerifyError(null);
    try {
      const result = await api.post<StoredShareAccess>(`/api/share/${token}/verify`, {
        password,
      });
      setMemoryToken(result.accessToken);
      try {
        window.sessionStorage.setItem(
          shareAccessStorageKey(token),
          JSON.stringify(result),
        );
        window.dispatchEvent(new Event(SHARE_ACCESS_EVENT));
      } catch {
        // 浏览器禁用存储时仅保持当前页面状态，不影响访问。
      }
    } catch (verifyFailure) {
      setVerifyError(
        verifyFailure instanceof Error ? verifyFailure.message : "提取码验证失败",
      );
    } finally {
      setVerifying(false);
    }
  };

  const fileUrl = (fileId?: string, inline = false) => {
    const params = new URLSearchParams();
    if (accessToken) params.set("accessToken", accessToken);
    if (fileId) params.set("fileId", fileId);
    if (inline) params.set("inline", "1");
    const query = params.toString();
    return `/api/share/${token}/download${query ? `?${query}` : ""}`;
  };

  const directFileItem: SharedItem | null =
    share?.kind === "file" && share.fileId
      ? {
          kind: "file",
          id: share.fileId,
          name: share.name,
          size: share.size,
          mimeType: share.mimeType,
        }
      : null;

  const enterFolder = (id: string) => {
    setHistory((items) => [...items, currentFolder]);
    setCurrentFolder(id);
  };

  const goBack = () => {
    const previous = history[history.length - 1] ?? null;
    setHistory((items) => items.slice(0, -1));
    setCurrentFolder(previous);
  };

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-3xl items-center gap-2.5 px-4">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-white">
            <Cloud className="size-4" />
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-foreground">VaultCabin</p>
            <p className="text-[11px] text-muted">安全分享</p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-surface py-20 text-sm text-muted">
            <Spinner className="size-4" />
            正在加载分享内容…
          </div>
        ) : error || !share ? (
          <div className="rounded-2xl border border-border bg-surface px-6 py-16 text-center">
            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-surface-muted text-muted">
              <Link2Off className="size-6" />
            </div>
            <h1 className="mt-4 text-lg font-semibold text-foreground">分享不可用</h1>
            <p className="mt-1 text-sm text-muted">
              {error instanceof Error ? error.message : "链接不存在或已被取消"}
            </p>
          </div>
        ) : !unlocked ? (
          <div className="mx-auto max-w-sm rounded-2xl border border-border bg-surface p-6 shadow-sm">
            <div className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
              <Lock className="size-5" />
            </div>
            <h1 className="mt-4 text-lg font-semibold text-foreground">该分享需要提取码</h1>
            <Tooltip content={share.name} className="max-w-full">
              <p className="mt-1 truncate text-sm text-muted">{share.name}</p>
            </Tooltip>

            <div className="mt-5 space-y-3">
              <Input
                label="提取码"
                requiredMark
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="请输入提取码"
                autoFocus
                maxLength={16}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && password.trim()) void verify();
                }}
                error={verifyError ?? undefined}
              />
              <Button
                variant="primary"
                className="w-full"
                loading={verifying}
                onClick={verify}
                disabled={!password.trim()}
              >
                验证并访问
              </Button>
            </div>

            <p className="mt-4 text-xs text-muted">
              由 {share.ownerName} 分享 · 请向分享者获取提取码
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <div className="flex items-start gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft">
                  {share.kind === "file" ? (
                    <FileIcon name={share.name} mimeType={share.mimeType} className="size-6" />
                  ) : (
                    <Folder className="size-6 text-primary" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h1 className="break-all text-base font-semibold text-foreground">
                    {share.name}
                  </h1>
                  <p className="mt-0.5 text-xs text-muted">
                    {share.ownerName} 分享 ·{" "}
                    {share.kind === "file" ? formatBytes(share.size) : "文件夹"}
                  </p>
                </div>

                {share.kind === "file" ? (
                  <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                    {isPreviewable(share.name, share.mimeType) && directFileItem ? (
                      <button
                        type="button"
                        onClick={() => setPreviewItem(directFileItem)}
                        className="inline-flex h-9 items-center justify-center rounded-lg border border-border px-3 text-sm text-foreground transition-colors hover:bg-surface-muted"
                      >
                        预览
                      </button>
                    ) : null}
                    <a
                      href={fileUrl()}
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
                    >
                      <Download className="size-4" />
                      下载
                    </a>
                  </div>
                ) : (
                  <a
                    href={`/api/share/${token}/download${
                      accessToken ? `?accessToken=${encodeURIComponent(accessToken)}` : ""
                    }`}
                    className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
                  >
                    <Download className="size-4" />
                    下载全部
                  </a>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-border pt-3 text-xs text-muted">
                <span>
                  有效期：
                  {share.expiresAt ? formatDate(share.expiresAt) : "永久有效"}
                </span>
                <span>
                  下载次数：
                  {share.downloadCount}
                  {share.maxDownloads ? ` / ${share.maxDownloads}` : " / 不限"}
                </span>
              </div>
            </div>

            {share.kind === "folder" ? (
              <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
                <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
                  {currentFolder ? (
                    <button
                      type="button"
                      onClick={goBack}
                      className="flex items-center gap-1 text-sm text-muted transition-colors hover:text-foreground"
                    >
                      <ArrowLeft className="size-4" />
                      返回上一级
                    </button>
                  ) : (
                    <span className="text-sm font-medium text-foreground">文件夹内容</span>
                  )}
                  <span className="text-xs text-muted">
                    {folderData?.items.length ?? 0} 项
                  </span>
                </div>

                {folderLoading ? (
                  <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted">
                    <Spinner className="size-4" />
                    加载中…
                  </div>
                ) : folderError ? (
                  <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
                    <p className="text-sm text-muted">
                      {folderError instanceof Error ? folderError.message : "分享内容加载失败"}
                    </p>
                    {folderError instanceof ApiError && folderError.code === "SHARE_LOCKED" ? (
                      <Button variant="secondary" size="sm" onClick={clearAccess}>
                        重新输入提取码
                      </Button>
                    ) : null}
                  </div>
                ) : (folderData?.items.length ?? 0) === 0 ? (
                  <div className="flex flex-col items-center gap-2 py-14 text-center">
                    <FolderOpen className="size-8 text-muted" />
                    <p className="text-sm text-muted">此文件夹为空</p>
                  </div>
                ) : (
                  <ul className="divide-y divide-border">
                    {folderData?.items.map((item) => (
                      <li key={`${item.kind}-${item.id}`}>
                        {item.kind === "folder" ? (
                          <button
                            type="button"
                            onClick={() => enterFolder(item.id)}
                            className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-muted/60"
                          >
                            <Folder className="size-5 shrink-0 text-primary" />
                            <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                              {item.name}
                            </span>
                            <ChevronRight className="size-4 shrink-0 text-muted" />
                          </button>
                        ) : (
                          <div className="flex items-center gap-3 px-4 py-3">
                            <FileIcon
                              name={item.name}
                              mimeType={item.mimeType}
                              className="size-5 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <Tooltip content={item.name} className="min-w-0 max-w-full">
                                <p className="truncate text-sm text-foreground">{item.name}</p>
                              </Tooltip>
                              <p className="text-xs text-muted">{formatBytes(item.size)}</p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              {isPreviewable(item.name, item.mimeType) ? (
                                <button
                                  type="button"
                                  onClick={() => setPreviewItem(item)}
                                  className="rounded-lg px-2 py-1.5 text-xs text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
                                >
                                  预览
                                </button>
                              ) : null}
                              <a
                                href={fileUrl(item.id)}
                                className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary-soft"
                              >
                                <Download className="size-3.5" />
                                下载
                              </a>
                            </div>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
        )}
      </main>

      {previewItem && share ? (
        <PreviewModal
          key={previewItem.id}
          item={{
            kind: "file",
            id: previewItem.id,
            name: previewItem.name,
            folderId: null,
            size: previewItem.size ?? 0,
            mimeType: previewItem.mimeType ?? "",
            sha256: "",
            updatedAt: "",
            starred: false,
          } satisfies FileView}
          previewUrl={fileUrl(
            share.kind === "file" ? undefined : previewItem.id,
            true,
          )}
          downloadUrl={fileUrl(
            share.kind === "file" ? undefined : previewItem.id,
          )}
          onClose={() => setPreviewItem(null)}
        />
      ) : null}
    </div>
  );
}