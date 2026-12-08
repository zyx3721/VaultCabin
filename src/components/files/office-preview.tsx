"use client";

import { Download, FileWarning, Loader2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { fileExtension, fileKind } from "@/lib/format";
import type { FileView } from "@/lib/types";
import { cn } from "@/lib/cn";
import {
  MAX_PREVIEW_COLUMNS,
  MAX_PREVIEW_ROWS,
  parseSpreadsheet,
  type FormattedSheet,
} from "./spreadsheet-parser";

const MAX_OFFICE_PREVIEW_BYTES = 50 * 1024 * 1024;

export function OfficePreview({
  item,
  maximized,
  previewUrl,
  downloadUrl,
}: {
  item: FileView;
  maximized: boolean;
  previewUrl?: string;
  downloadUrl?: string;
}) {
  const kind = fileKind(item.name, item.mimeType);
  const extension = fileExtension(item.name);
  const sourceUrl = previewUrl ?? `/api/files/${item.id}/preview`;
  const fileDownloadUrl = downloadUrl ?? `/api/files/${item.id}/download`;
  const formatSupported =
    (kind === "word" && extension === "docx") ||
    kind === "sheet" ||
    (kind === "slides" && extension === "pptx");
  const tooLarge = item.size > MAX_OFFICE_PREVIEW_BYTES;
  const supported = formatSupported && !tooLarge;

  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<{ destroy(): void } | null>(null);
  const [buffer, setBuffer] = useState<ArrayBuffer | null>(null);
  const [loading, setLoading] = useState(supported);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sheets, setSheets] = useState<FormattedSheet[]>([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [wordMode, setWordMode] = useState<"layout" | "text">("layout");
  const [wordHtml, setWordHtml] = useState<string | null>(null);
  const [slidesEmpty, setSlidesEmpty] = useState(false);

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    fetch(sourceUrl, { credentials: "same-origin" })
      .then(async (response) => {
        if (!response.ok) throw new Error("无法读取文件内容");
        return response.arrayBuffer();
      })
      .then((data) => {
        if (!cancelled) setBuffer(data);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Office 文件加载失败，请下载后查看。");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [sourceUrl, supported]);

  useEffect(() => {
    if (!buffer || kind !== "word") return;
    let cancelled = false;
    Promise.all([import("mammoth"), import("dompurify")])
      .then(async ([mammoth, dompurifyModule]) => {
        const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
        if (cancelled) return;
        setWordHtml(
          dompurifyModule.default.sanitize(result.value, {
            USE_PROFILES: { html: true },
          }),
        );
      })
      .catch(() => {
        if (!cancelled) setWordHtml(null);
      });
    return () => {
      cancelled = true;
    };
  }, [buffer, kind]);

  useEffect(() => {
    if (!buffer || !supported) return;
    let disposed = false;

    const render = async () => {
      setRendering(true);
      setError(null);
      try {
        if (kind === "word") {
          const { renderAsync } = await import("docx-preview");
          if (disposed || !containerRef.current) return;
          containerRef.current.innerHTML = "";
          await renderAsync(buffer, containerRef.current, containerRef.current, {
            className: "docx",
            inWrapper: true,
            breakPages: true,
            ignoreLastRenderedPageBreak: false,
            useBase64URL: true,
            renderHeaders: true,
            renderFooters: true,
          });
          // 文本框/艺术字可能包含文字但无法正常绘制，自动切到可读的文本模式。
          if (
            containerRef.current &&
            containerRef.current.textContent?.trim() &&
            !containerRef.current.innerText.trim()
          ) {
            setWordMode("text");
          }
        } else if (kind === "sheet") {
          const parsed = await parseSpreadsheet(buffer, extension);
          if (disposed) return;
          setSheets(parsed);
          setActiveSheet(0);
        } else if (kind === "slides") {
          const { init } = await import("pptx-preview");
          if (disposed || !containerRef.current) return;
          viewerRef.current?.destroy();
          containerRef.current.innerHTML = "";
          const width = Math.min(1000, Math.max(480, containerRef.current.clientWidth || 960));
          const viewer = init(containerRef.current, {
            width,
            height: Math.round((width * 9) / 16),
            mode: "list",
          });
          viewerRef.current = viewer;
          await viewer.preview(buffer);
          if (!disposed) setSlidesEmpty(viewer.slideCount === 0);
        }
      } catch {
        if (!disposed) setError("该 Office 文件无法解析，可能已损坏或使用了不支持的格式。");
      } finally {
        if (!disposed) {
          setLoading(false);
          setRendering(false);
        }
      }
    };

    void render();
    return () => {
      disposed = true;
      viewerRef.current?.destroy();
      viewerRef.current = null;
    };
  }, [buffer, extension, kind, maximized, supported]);

  const currentSheet = useMemo(
    () => sheets[activeSheet] ?? null,
    [activeSheet, sheets],
  );
  const busy = loading || rendering;

  if (tooLarge) {
    return (
      <PreviewFallback
        downloadUrl={fileDownloadUrl}
        message="文件超过 50 MB，为避免浏览器内存压力，请下载后查看。"
      />
    );
  }

  if (!formatSupported) {
    const legacyOffice = extension === "doc" || extension === "ppt";
    return (
      <PreviewFallback
        downloadUrl={fileDownloadUrl}
        message={
          legacyOffice
            ? `旧版 .${extension} 需要启用 OnlyOffice 文档服务后才能高保真预览；当前请下载查看。`
            : `暂不支持 .${extension || "?"} 格式的在线预览，请下载后使用 Office 查看。`
        }
      />
    );
  }

  return (
    <div
      className={cn(
        "flex min-h-0 flex-col",
        maximized ? "min-h-0 flex-1" : "h-[65dvh]",
      )}
    >
      {busy ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 animate-spin" />
          正在解析 Office 文件…
        </div>
      ) : null}

      {error ? (
        <PreviewFallback downloadUrl={fileDownloadUrl} message={error} compact />
      ) : null}

      {!busy && !error && kind === "word" ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <div className="flex shrink-0 items-center justify-between rounded-lg border border-border bg-surface-muted px-2 py-1.5">
            <span className="px-1 text-xs text-muted">Word 文档预览</span>
            <div className="flex rounded-md border border-border bg-surface p-0.5">
              {(
                [
                  ["layout", "版式预览"],
                  ["text", "文本模式"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setWordMode(value)}
                  className={cn(
                    "rounded px-2 py-1 text-[11px] transition-colors",
                    wordMode === value
                      ? "bg-primary text-white"
                      : "text-muted hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div
            ref={containerRef}
            className={cn(
              "thin-scrollbar flex-1 overflow-auto rounded-lg border border-border bg-[#f3f4f6] p-2 [&_.docx-wrapper]:bg-transparent [&_.docx-wrapper]:p-0",
              wordMode !== "layout" && "hidden",
            )}
          />
          {wordMode === "text" ? (
            <div className="thin-scrollbar flex-1 overflow-auto rounded-lg border border-border bg-surface p-5">
              {wordHtml ? (
                <div
                  className="mx-auto max-w-3xl text-sm leading-7 text-foreground [&_h1]:mb-3 [&_h1]:mt-5 [&_h1]:text-2xl [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:mb-2 [&_h3]:mt-4 [&_h3]:text-base [&_h3]:font-semibold [&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1.5 [&_th]:border [&_th]:border-border [&_th]:bg-surface-muted [&_th]:px-2 [&_th]:py-1.5 [&_img]:my-2 [&_img]:max-w-full [&_img]:rounded"
                  dangerouslySetInnerHTML={{ __html: wordHtml }}
                />
              ) : (
                <div className="flex h-full items-center justify-center gap-2 text-sm text-muted">
                  <Loader2 className="size-4 animate-spin" />
                  正在提取文档文本…
                </div>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {!busy && !error && kind === "sheet" ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border">
          <div className="thin-scrollbar flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-surface-muted px-2 py-1.5">
            {sheets.map((sheet, index) => (
              <button
                key={`${sheet.name}-${index}`}
                type="button"
                onClick={() => setActiveSheet(index)}
                className={cn(
                  "shrink-0 rounded-md px-2.5 py-1 text-xs transition-colors",
                  activeSheet === index
                    ? "bg-surface font-medium text-foreground shadow-sm"
                    : "text-muted hover:bg-surface hover:text-foreground",
                )}
              >
                {sheet.name || `Sheet${index + 1}`}
              </button>
            ))}
          </div>
          <div className="thin-scrollbar flex-1 overflow-auto bg-surface">
            {currentSheet ? (
              <table
                className="min-w-full table-fixed border-collapse text-xs"
                style={{
                  width: Math.max(
                    320,
                    currentSheet.widths.reduce((total, width) => total + width, 0),
                  ),
                }}
              >
                <colgroup>
                  {currentSheet.widths.map((width, index) => (
                    <col key={index} style={{ width }} />
                  ))}
                </colgroup>
                <tbody>
                  {currentSheet.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, cellIndex) =>
                        cell.hidden ? null : (
                          <td
                            key={cellIndex}
                            rowSpan={cell.rowSpan}
                            colSpan={cell.colSpan}
                            className="whitespace-pre-wrap break-words border border-border/70 px-2 py-1 align-top text-foreground"
                            style={cell.style}
                            title={cell.text}
                          >
                            {cell.text}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="p-6 text-center text-sm text-muted">工作表为空</p>
            )}
          </div>
          {currentSheet &&
          (currentSheet.totalRows > MAX_PREVIEW_ROWS ||
            currentSheet.totalColumns > MAX_PREVIEW_COLUMNS) ? (
            <p className="shrink-0 border-t border-border bg-surface-muted px-3 py-1.5 text-[11px] text-muted">
              当前仅展示前 {MAX_PREVIEW_ROWS} 行、{MAX_PREVIEW_COLUMNS} 列；完整内容请下载查看。
            </p>
          ) : null}
        </div>
      ) : null}

      {!busy && !error && kind === "slides" ? (
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div
            ref={containerRef}
            className="thin-scrollbar flex-1 overflow-auto rounded-lg border border-border bg-surface-muted p-2"
          />
          {slidesEmpty && !busy ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-lg bg-surface/95 text-center">
              <p className="text-sm font-medium text-foreground">该演示文稿没有可显示的幻灯片</p>
              <p className="text-xs text-muted">
                文件可能为空，或使用了当前浏览器预览不支持的版式。
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function PreviewFallback({
  downloadUrl,
  message,
  compact = false,
}: {
  downloadUrl: string;
  message: string;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 text-center",
        compact ? "min-h-0 flex-1" : "h-[40dvh]",
      )}
    >
      <div className="flex size-11 items-center justify-center rounded-xl bg-surface-muted text-muted">
        <FileWarning className="size-5" />
      </div>
      <p className="max-w-md text-sm text-muted">{message}</p>
      <a
        href={downloadUrl}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
      >
        <Download className="size-4" />
        下载文件
      </a>
    </div>
  );
}
