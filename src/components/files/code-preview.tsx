"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { copyText } from "@/lib/clipboard";
import { codeLanguage } from "@/lib/format";

const MAX_HIGHLIGHT_BYTES = 300000;

export function CodePreview({
  content,
  filename,
  className,
  showHeader = true,
}: {
  content: string;
  filename: string;
  className?: string;
  showHeader?: boolean;
}) {
  const [html, setHtml] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const source = content.slice(0, MAX_HIGHLIGHT_BYTES);
    import("highlight.js")
      .then(({ default: hljs }) => {
        if (cancelled) return;
        const language = codeLanguage(filename);
        const result =
          language && hljs.getLanguage(language)
            ? hljs.highlight(source, { language, ignoreIllegals: true })
            : hljs.highlightAuto(source);
        setHtml(result.value);
      })
      .catch(() => {
        if (!cancelled) setHtml(null);
      });
    return () => {
      cancelled = true;
    };
  }, [content, filename]);

  const copy = async () => {
    try {
      await copyText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={cn("flex min-h-0 flex-col overflow-hidden rounded-lg border border-border", className)}>
      {showHeader ? (
        <div className="flex shrink-0 items-center justify-between border-b border-border bg-surface-muted px-3 py-1.5">
          <span className="truncate font-mono text-[11px] text-muted">
            {codeLanguage(filename) ?? "auto"} · {filename}
          </span>
          <button
            type="button"
            onClick={() => void copy()}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted transition-colors hover:bg-surface hover:text-foreground"
          >
            {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
            {copied ? "已复制" : "复制"}
          </button>
        </div>
      ) : null}
      <div className="thin-scrollbar min-h-0 flex-1 overflow-auto bg-[#0d1117]">
        <pre className="m-0 min-w-full p-4 text-xs leading-relaxed">
          <code
            className="hljs bg-transparent p-0"
            dangerouslySetInnerHTML={{ __html: html ?? escapeHtml(content) }}
          />
        </pre>
      </div>
      {content.length > MAX_HIGHLIGHT_BYTES ? (
        <p className="shrink-0 border-t border-border bg-surface-muted px-3 py-1.5 text-[11px] text-muted">
          内容较大，仅高亮前 300 KB。
        </p>
      ) : null}
    </div>
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
