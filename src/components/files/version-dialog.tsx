"use client";

import { Download, RotateCcw, Trash2, UploadCloud } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Button, Modal, Skeleton } from "@/components/ui";
import { ErrorState } from "@/components/ui/error-state";
import { useToast } from "@/components/ui/toast";
import { useUpload } from "@/components/upload/upload-manager";
import { api } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";
import type { FileVersionItem, FileVersionsResponse, FileView } from "@/lib/types";

export function VersionDialog({
  file,
  spaceId,
  onClose,
  onChanged,
}: {
  file: FileView;
  spaceId: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const { addVersion } = useUpload();
  const inputRef = useRef<HTMLInputElement>(null);
  const { data, isLoading, error, mutate } = useSWR<FileVersionsResponse>(
    `/api/files/${file.id}/versions`,
    api.get,
  );
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = useState<FileVersionItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<FileVersionItem | null>(null);

  useEffect(() => {
    const handler = () => {
      void mutate();
      onChanged();
    };
    window.addEventListener("vaultcabin:uploaded", handler);
    return () => window.removeEventListener("vaultcabin:uploaded", handler);
  }, [mutate, onChanged]);

  const restore = async (versionId: string) => {
    setRestoringId(versionId);
    try {
      await api.post(`/api/files/${file.id}/versions/${versionId}/restore`);
      toast.success("已回滚到该版本");
      setConfirmRestore(null);
      await mutate();
      onChanged();
      window.dispatchEvent(new Event("vaultcabin:storage-changed"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "回滚失败");
    } finally {
      setRestoringId(null);
    }
  };

  const removeVersion = async (version: FileVersionItem) => {
    if (!version.id) return;
    setDeletingId(version.id);
    try {
      await api.delete(`/api/files/${file.id}/versions/${version.id}`);
      toast.success(`已删除 v${version.version}`);
      setConfirmDelete(null);
      await mutate();
      onChanged();
      window.dispatchEvent(new Event("vaultcabin:storage-changed"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除版本失败");
    } finally {
      setDeletingId(null);
    }
  };

  const downloadVersion = (version: FileVersionItem) => {
    if (!version.id) return;
    const link = document.createElement("a");
    link.href = `/api/files/${file.id}/versions/${version.id}/download`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const uploadNew = (fileList: FileList | null) => {
    const picked = fileList?.[0];
    if (!picked) return;
    addVersion(picked, file.id, spaceId);
    toast.success("已加入新版本上传任务，完成后自动刷新");
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="版本历史"
      description={file.name}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            关闭
          </Button>
          <Button variant="primary" onClick={() => inputRef.current?.click()}>
            <UploadCloud className="size-4" />
            上传新版本
          </Button>
        </>
      }
    >
      {error ? (
        <ErrorState onRetry={() => void mutate()} />
      ) : isLoading || !data ? (
        <div className="space-y-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <p className="text-xs font-medium text-muted">当前版本</p>
            <div className="mt-1 flex items-center justify-between rounded-lg border border-primary/30 bg-primary-soft px-3 py-2.5">
              <div>
                <p className="text-sm font-medium text-foreground">v{data.current.version}</p>
                <p className="text-xs text-muted">
                  {formatBytes(data.current.size)} · {formatDate(data.current.createdAt)}
                </p>
              </div>
              <span className="text-xs text-primary">当前</span>
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-muted">
              历史版本（{data.history.length}）
            </p>
            {data.history.length === 0 ? (
              <p className="mt-2 text-sm text-muted">
                暂无历史版本。上传新版本后会保留旧内容，可随时回滚。
              </p>
            ) : (
              <ul className="mt-1 divide-y divide-border rounded-lg border border-border">
                {data.history.map((version) => (
                  <li
                    key={version.id ?? `${version.version}`}
                    className="flex items-center justify-between gap-3 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm text-foreground">v{version.version}</p>
                      <p className="text-xs text-muted">
                        {formatBytes(version.size)} · {formatDate(version.createdAt)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => downloadVersion(version)}
                      >
                        <Download className="size-3.5" />
                        下载
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setConfirmRestore(version)}
                      >
                        <RotateCcw className="size-3.5" />
                        回滚
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-danger hover:bg-danger-soft"
                        loading={deletingId === version.id}
                        onClick={() => setConfirmDelete(version)}
                      >
                        <Trash2 className="size-3.5" />
                        删除
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <p className="text-xs text-muted">
            历史版本占用存储空间，最多保留 {data.maxVersions} 个；超出后自动清理最旧版本，永久删除文件时会一并释放。
          </p>
        </div>
      )}

      <Modal
        open={Boolean(confirmRestore)}
        onClose={() => setConfirmRestore(null)}
        title="回滚版本"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmRestore(null)}>
              取消
            </Button>
            <Button
              loading={Boolean(restoringId)}
              onClick={() => confirmRestore?.id && void restore(confirmRestore.id)}
            >
              确认回滚
            </Button>
          </>
        }
      >
        <p className="text-sm text-foreground">
          确定回滚到 v{confirmRestore?.version} 吗？
        </p>
        <p className="mt-2 text-xs text-muted">
          当前内容会保存为历史版本，回滚后仍可再次恢复。
        </p>
      </Modal>

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="删除历史版本"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(null)}>
              取消
            </Button>
            <Button
              variant="danger"
              loading={Boolean(deletingId)}
              onClick={() => confirmDelete && void removeVersion(confirmDelete)}
            >
              删除版本
            </Button>
          </>
        }
      >
        <p className="text-sm text-foreground">
          确定删除 v{confirmDelete?.version} 吗？
        </p>
        <p className="mt-2 text-xs text-danger">
          该版本将永久删除并释放对应存储空间，此操作不可恢复。
        </p>
      </Modal>

      <input
        ref={inputRef}
        type="file"
        className="hidden"
        onChange={(event) => {
          uploadNew(event.target.files);
          event.target.value = "";
        }}
      />
    </Modal>
  );
}