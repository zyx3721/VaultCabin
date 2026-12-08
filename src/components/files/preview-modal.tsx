"use client";

import { Code2, Download, Eye, Loader2, Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, IconButton, Modal } from "@/components/ui";
import {
  fileKind,
  formatBytes,
  isCodeFile,
  isGifFile,
  isMarkdownFile,
  isSvgFile,
  isTextSniffableFile,
} from "@/lib/format";
import { isLikelyTextBytes, TEXT_PROBE_BYTES } from "@/lib/text-sniff";
import { cn } from "@/lib/cn";
import type { FileView } from "@/lib/types";
import { CodePreview } from "./code-preview";
import { ImagePreview } from "./image-preview";
import { MarkdownContent } from "./markdown-content";
import { OnlyOfficePreview } from "./onlyoffice-editor";
import { SvgPreview } from "./svg-preview";

export function PreviewModal({
  item,
  onClose,
  previewUrl: previewUrlProp,
  downloadUrl: downloadUrlProp,
}: {
  item: FileView;
  onClose: () => void;
  previewUrl?: string;
  downloadUrl?: string;
}) {
  const kind = fileKind(item.name, item.mimeType);
  const isSvg = isSvgFile(item.name, item.mimeType);
  const isGif = isGifFile(item.name, item.mimeType);
  const sniffable = isTextSniffableFile(item.name, item.mimeType);
  const emptySniffable = sniffable && item.size === 0;
  const previewUrl = previewUrlProp ?? `/api/files/${item.id}/preview`;
  const downloadUrl = downloadUrlProp ?? `/api/files/${item.id}/download`;

  const [textMode, setTextMode] = useState(kind === "text" || emptySniffable);
  const [probing, setProbing] = useState(sniffable && !emptySniffable);
  const [text, setText] = useState<string | null>(emptySniffable ? "" : null);
  const [textError, setTextError] = useState(false);
  const [textLoading, setTextLoading] = useState(kind === "text");
  const [markdownSource, setMarkdownSource] = useState(false);
  const [maximized, setMaximized] = useState(false);

  const markdown = textMode && isMarkdownFile(item.name);
  const code = textMode && !markdown && isCodeFile(item.name);

  useEffect(() => {
    if (!sniffable || emptySniffable) return;

    let cancelled = false;
    const controller = new AbortController();

    fetch(previewUrl, {
      credentials: "same-origin",
      headers: { Range: `bytes=0-${TEXT_PROBE_BYTES - 1}` },
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return false;
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (cancelled || !isLikelyTextBytes(bytes)) return false;

        if (item.size <= TEXT_PROBE_BYTES) {
          setText(new TextDecoder().decode(bytes));
          setTextLoading(false);
        } else {
          setTextLoading(true);
        }
        return true;
      })
      .then((isText) => {
        if (cancelled) return;
        setProbing(false);
        if (isText) setTextMode(true);
      })
      .catch(() => {
        if (!cancelled && !controller.signal.aborted) setProbing(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [sniffable, emptySniffable, previewUrl, item.size]);

  useEffect(() => {
    if (!textMode || text !== null) return;

    let cancelled = false;

    fetch(previewUrl, { credentials: "same-origin" })
      .then(async (response) => {
        if (!response.ok) throw new Error("预览失败");
        return response.text();
      })
      .then((value) => {
        if (cancelled) return;
        setText(value.slice(0, 300000));
      })
      .catch(() => {
        if (!cancelled) setTextError(true);
      })
      .finally(() => {
        if (!cancelled) setTextLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [textMode, previewUrl, text]);

  const canMaximize = kind !== "archive" && (kind !== "file" || textMode);

  return (
    <Modal
      open
      onClose={onClose}
      title={item.name}
      description={`${formatBytes(item.size)} · ${item.mimeType || "未知类型"}`}
      size="xl"
      maximized={maximized}
      bodyClassName={maximized ? "flex min-h-0 flex-col overflow-hidden" : undefined}
      actions={
        <>
          {markdown && !textLoading && !textError ? (
            <IconButton
              label={markdownSource ? "切换到渲染预览" : "查看 Markdown 源码"}
              onClick={() => setMarkdownSource((value) => !value)}
            >
              {markdownSource ? <Eye className="size-4" /> : <Code2 className="size-4" />}
            </IconButton>
          ) : null}
          {canMaximize ? (
            <IconButton
              label={maximized ? "退出最大化" : "界面内最大化"}
              onClick={() => setMaximized((value) => !value)}
            >
              {maximized ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </IconButton>
          ) : null}
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            关闭
          </Button>
          <a
            href={downloadUrl}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-white shadow-sm transition-colors hover:bg-primary-hover"
          >
            <Download className="size-4" />
            下载
          </a>
        </>
      }
    >
      {kind === "image" ? (
        isSvg ? (
          <div className={cn("flex items-center justify-center", maximized && "min-h-0 flex-1")}>
            <SvgPreview
              key={previewUrl}
              src={previewUrl}
              name={item.name}
              size={item.size}
              maximized={maximized}
            />
          </div>
        ) : (
          <ImagePreview
            key={previewUrl}
            src={previewUrl}
            name={item.name}
            isGif={isGif}
            maximized={maximized}
          />
        )
      ) : null}

      {kind === "video" ? (
        <video
          src={previewUrl}
          controls
          className={cn(
            "mx-auto w-full rounded-lg bg-black",
            maximized ? "max-h-full flex-1" : "max-h-[65dvh]",
          )}
        />
      ) : null}

      {kind === "audio" ? (
        <div className="py-8">
          <audio src={previewUrl} controls className="w-full" />
        </div>
      ) : null}

      {kind === "pdf" ? (
        <div className={cn("flex min-h-0", maximized && "flex-1")}>
          <iframe
            src={previewUrl}
            title={item.name}
            className={cn(
              "w-full rounded-lg border border-border",
              maximized ? "h-full" : "h-[65dvh]",
            )}
          />
        </div>
      ) : null}

      {textMode ? (
        textLoading ? (
          <div className="flex h-40 items-center justify-center gap-2 text-sm text-muted">
            <Loader2 className="size-4 animate-spin" /> 正在加载文本内容…
          </div>
        ) : textError ? (
          <p className="py-8 text-center text-sm text-muted">无法在线预览，请下载后查看。</p>
        ) : markdown && !markdownSource ? (
          <div
            className={cn(
              "thin-scrollbar overflow-auto rounded-lg border border-border bg-surface p-4",
              maximized ? "min-h-0 flex-1" : "max-h-[65dvh]",
            )}
          >
            <MarkdownContent content={text ?? ""} />
          </div>
        ) : code ? (
          <div className={cn("flex min-h-0 flex-col", maximized ? "flex-1" : "")}>
            <CodePreview
              content={text ?? ""}
              filename={item.name}
              className={maximized ? "min-h-0 flex-1" : "h-[65dvh]"}
            />
            {(text?.length ?? 0) >= 300000 ? (
              <p className="mt-2 shrink-0 text-xs text-muted">
                内容较大，仅展示前 300 KB，下载后可查看完整内容。
              </p>
            ) : null}
          </div>
        ) : (
          <div className={cn(maximized && "flex min-h-0 flex-1 flex-col")}>
            <pre
              className={cn(
                "thin-scrollbar overflow-auto whitespace-pre-wrap break-words rounded-lg bg-surface-muted p-4 text-xs leading-relaxed text-foreground",
                maximized ? "min-h-0 flex-1" : "max-h-[65dvh]",
              )}
            >
              {text}
            </pre>
            {(text?.length ?? 0) >= 300000 ? (
              <p className="mt-2 shrink-0 text-xs text-muted">
                内容较大，仅展示前 300 KB，下载后可查看完整内容。
              </p>
            ) : null}
          </div>
        )
      ) : null}

      {kind === "word" || kind === "sheet" || kind === "slides" ? (
        <OnlyOfficePreview
          item={item}
          maximized={maximized}
          previewUrl={previewUrl}
          downloadUrl={downloadUrl}
        />
      ) : null}

      {probing ? (
        <div className="flex h-40 items-center justify-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 animate-spin" /> 正在识别文件内容…
        </div>
      ) : null}

      {kind === "archive" || (kind === "file" && !textMode && !probing) ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <p className="text-sm text-muted">该文件类型暂不支持在线预览，请下载后查看。</p>
          <a
            href={downloadUrl}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-white hover:bg-primary-hover"
          >
            <Download className="size-4" />
            下载文件
          </a>
        </div>
      ) : null}
    </Modal>
  );
}
