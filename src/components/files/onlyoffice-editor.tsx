"use client";

import { Download, Loader2, Maximize2, Minimize2, TriangleAlert } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import useSWR from "swr";
import { Button, IconButton, Modal } from "@/components/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { FileView } from "@/lib/types";
import { OfficePreview } from "./office-preview";

type OnlyOfficeConfigResponse = {
  enabled: boolean;
  documentServerUrl?: string;
  config?: Record<string, unknown>;
};

type DocEditorInstance = {
  destroyEditor?: () => void;
};

declare global {
  interface Window {
    DocsAPI?: {
      DocEditor: new (id: string, config: Record<string, unknown>) => DocEditorInstance;
    };
  }
}

let docsApiPromise: Promise<void> | null = null;

function loadDocsApi(documentServerUrl: string): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.DocsAPI) return Promise.resolve();
  if (docsApiPromise) return docsApiPromise;

  docsApiPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `${documentServerUrl}/web-apps/apps/api/documents/api.js`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      docsApiPromise = null;
      script.remove();
      reject(new Error("OnlyOffice 编辑器脚本加载失败"));
    };
    document.head.appendChild(script);
  });
  return docsApiPromise;
}

function useOnlyOfficeConfig(item: FileView, mode: "view" | "edit") {
  return useSWR<OnlyOfficeConfigResponse>(
    `/api/onlyoffice/config/${item.id}?mode=${mode}`,
    api.get,
    { revalidateOnFocus: false, shouldRetryOnError: false },
  );
}

export function OnlyOfficePreview({
  item,
  maximized,
  previewUrl,
  downloadUrl,
}: {
  item: FileView;
  maximized: boolean;
  previewUrl: string;
  downloadUrl: string;
}) {
  const { data, isLoading } = useOnlyOfficeConfig(item, "view");

  if (isLoading) {
    return (
      <div className="flex h-40 items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="size-4 animate-spin" />
        正在检查文档服务…
      </div>
    );
  }

  if (!data?.enabled || !data.config || !data.documentServerUrl) {
    return (
      <OfficePreview
        item={item}
        maximized={maximized}
        previewUrl={previewUrl}
        downloadUrl={downloadUrl}
      />
    );
  }

  return (
    <OnlyOfficeFrame
      documentServerUrl={data.documentServerUrl}
      config={data.config}
      maximized={maximized}
      downloadUrl={downloadUrl}
    />
  );
}

export function OnlyOfficeEditor({
  item,
  onClose,
  onSaved,
}: {
  item: FileView;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [maximized, setMaximized] = useState(true);
  const { data, error, isLoading } = useOnlyOfficeConfig(item, "edit");

  const close = () => {
    onSaved?.();
    onClose();
  };

  return (
    <Modal
      open
      onClose={close}
      title={`编辑 · ${item.name}`}
      description="Office 文档在线编辑，保存后自动生成新版本"
      size="xl"
      maximized={maximized}
      bodyClassName="flex min-h-0 flex-col overflow-hidden p-2"
      actions={
        <IconButton
          label={maximized ? "退出最大化" : "界面内最大化"}
          onClick={() => setMaximized((value) => !value)}
        >
          {maximized ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
        </IconButton>
      }
      footer={
        <Button variant="secondary" onClick={close}>
          关闭
        </Button>
      }
    >
      {isLoading ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 animate-spin" />
          正在连接 OnlyOffice…
        </div>
      ) : error ? (
        <OnlyOfficeUnavailable
          message={error instanceof Error ? error.message : "OnlyOffice 服务不可用"}
          item={item}
        />
      ) : data?.enabled && data.config && data.documentServerUrl ? (
        <OnlyOfficeFrame
          documentServerUrl={data.documentServerUrl}
          config={data.config}
          maximized={maximized}
        />
      ) : (
        <OnlyOfficeUnavailable
          message="当前未启用 OnlyOffice 文档服务，无法在线编辑 Office 文件。"
          item={item}
        />
      )}
    </Modal>
  );
}

function OnlyOfficeFrame({
  documentServerUrl,
  config,
  maximized,
  downloadUrl,
}: {
  documentServerUrl: string;
  config: Record<string, unknown>;
  maximized: boolean;
  downloadUrl?: string;
}) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const containerId = `onlyoffice-${reactId}`;
  const editorRef = useRef<DocEditorInstance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    loadDocsApi(documentServerUrl)
      .then(() => {
        if (cancelled) return;
        if (!window.DocsAPI) {
          setLoading(false);
          setError("OnlyOffice API 未就绪，请检查文档服务地址");
          return;
        }
        try {
          editorRef.current = new window.DocsAPI.DocEditor(containerId, config);
          setLoading(false);
        } catch (reason) {
          setLoading(false);
          setError(reason instanceof Error ? reason.message : "OnlyOffice 编辑器初始化失败");
        }
      })
      .catch((reason) => {
        if (cancelled) return;
        setLoading(false);
        setError(reason instanceof Error ? reason.message : "OnlyOffice 加载失败");
      });

    return () => {
      cancelled = true;
      editorRef.current?.destroyEditor?.();
      editorRef.current = null;
    };
  }, [config, containerId, documentServerUrl]);

  return (
    <div
      className={cn(
        "relative min-h-0 overflow-hidden rounded-lg border border-border bg-surface",
        maximized ? "flex-1" : "h-[65dvh]",
      )}
    >
      <div id={containerId} className="h-full w-full" />
      {loading ? (
        <div className="absolute inset-0 flex items-center justify-center gap-2 bg-surface text-sm text-muted">
          <Loader2 className="size-4 animate-spin" />
          正在加载文档…
        </div>
      ) : null}
      {error ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-surface px-6 text-center">
          <TriangleAlert className="size-7 text-warning" />
          <p className="text-sm text-muted">{error}</p>
          {downloadUrl ? (
            <a
              href={downloadUrl}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-white hover:bg-primary-hover"
            >
              <Download className="size-4" />
              下载文件
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function OnlyOfficeUnavailable({ message, item }: { message: string; item: FileView }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <TriangleAlert className="size-8 text-warning" />
      <p className="max-w-md text-sm text-muted">{message}</p>
      <a
        href={`/api/files/${item.id}/download`}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm text-foreground hover:bg-surface-muted"
      >
        <Download className="size-4" />
        下载后使用 Office 编辑
      </a>
    </div>
  );
}
