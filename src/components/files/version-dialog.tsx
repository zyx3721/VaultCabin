"use client";

import { RotateCcw, UploadCloud } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Button, Modal, Skeleton } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { useUpload } from "@/components/upload/upload-manager";
import { api } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";
import type { FileVersionsResponse, FileView } from "@/lib/types";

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
  const { data, isLoading, mutate } = useSWR<FileVersionsResponse>(
    `/api/files/${file.id}/versions`,
    api.get,
  );
  const [restoringId, setRestoringId] = useState<string | null>(null);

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
      await mutate();
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "回滚失败");
    } finally {
      setRestoringId(null);
    }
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
      {isLoading || !data ? (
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
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={restoringId === version.id}
                      onClick={() => version.id && void restore(version.id)}
                    >
                      <RotateCcw className="size-3.5" />
                      回滚
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <p className="text-xs text-muted">
            历史版本占用存储空间；永久删除文件时会一并释放对应版本。
          </p>
        </div>
      )}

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