"use client";

import {
  ArrowUpDown,
  Bold,
  Code2,
  Highlighter,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Loader2,
  Maximize2,
  Minus,
  Minimize2,
  Quote,
  Redo2,
  RemoveFormatting,
  RotateCcw,
  Save,
  Search,
  Sigma,
  Smile,
  Strikethrough,
  Subscript,
  Superscript,
  Table2,
  Underline,
  Undo2,
  WrapText,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button, IconButton, Modal } from "@/components/ui";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { fileExtension, formatBytes, isCodeFile, isMarkdownFile } from "@/lib/format";
import type { FileView } from "@/lib/types";
import { CodePreview } from "./code-preview";
import { DocumentSearchBar } from "./document-search-bar";
import { DocumentSearchHighlights } from "./document-search-highlights";
import { EditorTool, HeadingMenu, ToolDivider } from "./editor-tool";
import { MarkdownContent } from "./markdown-content";
import { useDocumentSearch } from "./use-document-search";

type EditableContent = {
  fileId: string;
  name: string;
  mimeType: string;
  size: number;
  version: number;
  content: string;
  updatedAt: string;
};

type SaveResult = {
  fileId: string;
  version: number;
  size: number;
  sha256: string;
  unchanged: boolean;
};

type EditorMode = "split" | "edit" | "preview";

export function DocumentEditor({
  item,
  onClose,
  onSaved,
}: {
  item: FileView;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const toast = useToast();
  const markdown = isMarkdownFile(item.name);
  const codeFile = isCodeFile(item.name);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const searchHighlightRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<{ past: string[]; future: string[]; lastSnapshotAt: number }>({
    past: [],
    future: [],
    lastSnapshotAt: 0,
  });

  const [content, setContent] = useState("");
  const [initialContent, setInitialContent] = useState("");
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<EditorMode>(markdown ? "split" : "edit");
  const [wrap, setWrap] = useState(false);
  const [maximized, setMaximized] = useState(true);
  const [syncScroll, setSyncScroll] = useState(true);
  const [confirmAction, setConfirmAction] = useState<"close" | "reset" | null>(null);
  const [historyState, setHistoryState] = useState({ canUndo: false, canRedo: false });

  const dirty = !loading && !loadError && content !== initialContent;

  const requireEditor = useCallback(() => {
    if (mode === "preview") setMode(markdown ? "split" : "edit");
  }, [markdown, mode]);

  const search = useDocumentSearch({
    content,
    textareaRef,
    highlightRef: searchHighlightRef,
    onRequireEditor: requireEditor,
  });
  const { openSearch } = search;

  useEffect(() => {
    let cancelled = false;
    api
      .get<EditableContent>(`/api/files/${item.id}/content`)
      .then((data) => {
        if (cancelled) return;
        setContent(data.content);
        setInitialContent(data.content);
        setVersion(data.version);
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : "文件内容加载失败");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id]);

  const save = useCallback(async () => {
    if (saving || loading || loadError || !dirty) return;
    setSaving(true);
    try {
      const result = await api.put<SaveResult>(`/api/files/${item.id}/content`, {
        content,
        expectedVersion: version,
      });
      setVersion(result.version);
      setInitialContent(content);
      toast.success(result.unchanged ? "内容未变化" : "已保存为新版本");
      onSaved?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }, [content, dirty, item.id, loadError, loading, onSaved, saving, toast, version]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        openSearch();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [save, openSearch]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const requestClose = () => {
    if (saving) return;
    if (dirty) {
      setConfirmAction("close");
      return;
    }
    onClose();
  };

  const runConfirmedAction = () => {
    if (confirmAction === "close") {
      setConfirmAction(null);
      onClose();
      return;
    }
    if (confirmAction === "reset") {
      recordHistory(true);
      setContent(initialContent);
      setConfirmAction(null);
    }
  };

  const syncHistoryState = () => {
    const history = historyRef.current;
    setHistoryState({
      canUndo: history.past.length > 0,
      canRedo: history.future.length > 0,
    });
  };

  const recordHistory = (force: boolean) => {
    const history = historyRef.current;
    const now = Date.now();
    if (!force && now - history.lastSnapshotAt < 700) return;
    history.past.push(content);
    if (history.past.length > 30) history.past.shift();
    history.future = [];
    history.lastSnapshotAt = now;
    syncHistoryState();
  };

  const updateContent = (next: string, snapshot = false) => {
    recordHistory(snapshot);
    setContent(next);
  };

  const undo = () => {
    const history = historyRef.current;
    const previous = history.past.pop();
    if (previous === undefined) return;
    history.future.push(content);
    history.lastSnapshotAt = 0;
    setContent(previous);
    syncHistoryState();
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const redo = () => {
    const history = historyRef.current;
    const next = history.future.pop();
    if (next === undefined) return;
    history.past.push(content);
    history.lastSnapshotAt = 0;
    setContent(next);
    syncHistoryState();
    window.requestAnimationFrame(() => textareaRef.current?.focus());
  };

  const handleEditorKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === "c" &&
      event.currentTarget.selectionStart === event.currentTarget.selectionEnd
    ) {
      event.preventDefault();
      search.openSearch();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "y") {
      event.preventDefault();
      redo();
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      replaceSelection("  ", "", "");
    }
  };

  const applyContentEdit = (next: string, start: number, end: number) => {
    const textarea = textareaRef.current;
    const scrollTop = textarea?.scrollTop ?? 0;
    flushSync(() => updateContent(next, true));
    if (!textarea) return;
    textarea.focus();
    textarea.setSelectionRange(start, end);
    textarea.scrollTop = scrollTop;
  };

  const replaceSelection = (before: string, after = "", placeholder = "") => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = content.slice(start, end) || placeholder;
    const next = `${content.slice(0, start)}${before}${selected}${after}${content.slice(end)}`;
    applyContentEdit(next, start + before.length, start + before.length + selected.length);
  };

  const transformSelectedLines = (transform: (line: string, index: number) => string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const lineStart = content.lastIndexOf("\n", start - 1) + 1;
    const lineEndRaw = content.indexOf("\n", end);
    const lineEnd = lineEndRaw === -1 ? content.length : lineEndRaw;
    const lines = content.slice(lineStart, lineEnd).split("\n");
    const nextBlock = lines.map(transform).join("\n");
    const next = content.slice(0, lineStart) + nextBlock + content.slice(lineEnd);
    applyContentEdit(next, lineStart, lineStart + nextBlock.length);
  };

  const setHeading = (level: 1 | 2 | 3 | 4 | 5 | 6) => {
    transformSelectedLines((line) => `${"#".repeat(level)} ${line.replace(/^#{1,6}\s+/, "")}`);
  };

  const toggleLinePrefix = (kind: "ul" | "ol" | "task" | "quote") => {
    const prefixes = (index: number) => {
      if (kind === "ul") return "- ";
      if (kind === "ol") return `${index + 1}. `;
      if (kind === "task") return "- [ ] ";
      return "> ";
    };
    transformSelectedLines((line, index) => {
      const prefix = prefixes(index);
      const isPrefixed =
        kind === "quote"
          ? line.startsWith("> ")
          : kind === "ol"
            ? /^\d+\.\s/.test(line)
            : kind === "task"
              ? /^-\s\[[ xX]\]\s/.test(line)
              : /^[-*+]\s/.test(line);
      if (isPrefixed) {
        return line
          .replace(/^>\s/, "")
          .replace(/^\d+\.\s/, "")
          .replace(/^[-*+]\s\[[ xX]\]\s/, "")
          .replace(/^[-*+]\s/, "");
      }
      return `${prefix}${line}`;
    });
  };

  const insertTable = () => {
    replaceSelection("\n| 列 1 | 列 2 |\n| --- | --- |\n| 内容 | 内容 |\n", "", "");
  };

  const changeIndent = (increase: boolean) => {
    transformSelectedLines((line) => (increase ? `  ${line}` : line.replace(/^ {1,4}/, "")));
  };

  const insertFootnote = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const numbers = [...content.matchAll(/\[\^(\d+)\]/g)].map((match) => Number(match[1]));
    const id = (numbers.length > 0 ? Math.max(...numbers) : 0) + 1;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const separator = content.endsWith("\n") ? "\n" : "\n\n";
    const next = `${content.slice(0, start)}[^${id}]${content.slice(end)}${separator}[^${id}]: 脚注内容\n`;
    applyContentEdit(next, start + `[^${id}]`.length, start + `[^${id}]`.length);
  };

  const clearFormatting = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    if (start === end) return;
    const plain = content
      .slice(start, end)
      .replace(/^#{1,6}\s+/gm, "")
      .replace(/^>\s?/gm, "")
      .replace(/^[-*+]\s(\[[ xX]\]\s)?/gm, "")
      .replace(/^\d+\.\s/gm, "")
      .replace(/\*\*|__|~~|`/g, "")
      .replace(/<\/?(u|mark|sup|sub)>/gi, "");
    const next = content.slice(0, start) + plain + content.slice(end);
    applyContentEdit(next, start, start + plain.length);
  };

  const syncPreviewScroll = (event: React.UIEvent<HTMLTextAreaElement>) => {
    const editor = event.currentTarget;
    const highlight = searchHighlightRef.current;
    if (highlight) {
      highlight.scrollTop = editor.scrollTop;
      highlight.scrollLeft = editor.scrollLeft;
    }
    if (!syncScroll || mode !== "split") return;
    const editorMax = editor.scrollHeight - editor.clientHeight;
    const preview = previewScrollRef.current;
    if (!preview) return;
    const previewMax = preview.scrollHeight - preview.clientHeight;
    const ratio = editorMax > 0 ? editor.scrollTop / editorMax : 0;
    preview.scrollTop = ratio * Math.max(0, previewMax);
  };

  const resetContent = () => {
    if (!dirty) return;
    setConfirmAction("reset");
  };

  const lineCount = content ? content.split("\n").length : 0;

  return (
    <Modal
      open
      onClose={requestClose}
      title={`编辑 · ${item.name}`}
      description={
        dirty
          ? "有未保存的修改 · Ctrl/Cmd + S 保存"
          : `版本 ${version || 1} · ${formatBytes(item.size)}`
      }
      size="xl"
      maximized={maximized}
      closeOnEscape={!confirmAction}
      bodyClassName="flex min-h-0 flex-col overflow-hidden"
      actions={
        <IconButton
          label={maximized ? "退出最大化" : "界面内最大化"}
          onClick={() => setMaximized((value) => !value)}
        >
          {maximized ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
        </IconButton>
      }
      footer={
        <>
          <span className="mr-auto text-xs text-muted">
            {lineCount} 行 · {content.length} 字符
            {wrap ? " · 自动换行" : ""}
          </span>
          <Button variant="secondary" onClick={requestClose} disabled={saving}>
            取消
          </Button>
          <Button
            variant="primary"
            onClick={() => void save()}
            loading={saving}
            disabled={loading || Boolean(loadError) || !dirty}
          >
            <Save className="size-4" />
            保存
          </Button>
        </>
      }
    >
      {loading ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 animate-spin" />
          正在加载文件内容…
        </div>
      ) : loadError ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
          <p className="text-sm text-muted">{loadError}</p>
          <Button variant="secondary" onClick={requestClose}>
            关闭
          </Button>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border">
          <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-border bg-surface-muted/70 px-2 py-1.5">
            {markdown ? (
              <>
                <HeadingMenu onSelect={setHeading} />
                <ToolDivider />
                <EditorTool label="加粗" onClick={() => replaceSelection("**", "**", "加粗文本")}>
                  <Bold className="size-4" />
                </EditorTool>
                <EditorTool label="斜体" onClick={() => replaceSelection("*", "*", "斜体文本")}>
                  <Italic className="size-4" />
                </EditorTool>
                <EditorTool
                  label="下划线"
                  onClick={() => replaceSelection("<u>", "</u>", "下划线文本")}
                >
                  <Underline className="size-4" />
                </EditorTool>
                <EditorTool label="删除线" onClick={() => replaceSelection("~~", "~~", "删除文本")}>
                  <Strikethrough className="size-4" />
                </EditorTool>
                <EditorTool
                  label="高亮"
                  onClick={() => replaceSelection("<mark>", "</mark>", "高亮文本")}
                >
                  <Highlighter className="size-4" />
                </EditorTool>
                <EditorTool
                  label="上标"
                  onClick={() => replaceSelection("<sup>", "</sup>", "上标")}
                >
                  <Superscript className="size-4" />
                </EditorTool>
                <EditorTool
                  label="下标"
                  onClick={() => replaceSelection("<sub>", "</sub>", "下标")}
                >
                  <Subscript className="size-4" />
                </EditorTool>
                <EditorTool label="行内代码" onClick={() => replaceSelection("`", "`", "code")}>
                  <Code2 className="size-4" />
                </EditorTool>
                <ToolDivider />
                <EditorTool label="无序列表" onClick={() => toggleLinePrefix("ul")}>
                  <List className="size-4" />
                </EditorTool>
                <EditorTool label="有序列表" onClick={() => toggleLinePrefix("ol")}>
                  <ListOrdered className="size-4" />
                </EditorTool>
                <EditorTool label="任务列表" onClick={() => toggleLinePrefix("task")}>
                  <ListChecks className="size-4" />
                </EditorTool>
                <EditorTool label="引用" onClick={() => toggleLinePrefix("quote")}>
                  <Quote className="size-4" />
                </EditorTool>
                <EditorTool label="增加缩进" onClick={() => changeIndent(true)}>
                  <IndentIncrease className="size-4" />
                </EditorTool>
                <EditorTool label="减少缩进" onClick={() => changeIndent(false)}>
                  <IndentDecrease className="size-4" />
                </EditorTool>
                <ToolDivider />
                <EditorTool
                  label="链接"
                  onClick={() => replaceSelection("[", "](https://)", "链接文字")}
                >
                  <Link2 className="size-4" />
                </EditorTool>
                <EditorTool
                  label="图片"
                  onClick={() => replaceSelection("![", "](https://)", "图片描述")}
                >
                  <ImageIcon className="size-4" />
                </EditorTool>
                <EditorTool
                  label="代码块"
                  onClick={() => replaceSelection("\n```\n", "\n```\n", "代码")}
                >
                  <Code2 className="size-4" />
                </EditorTool>
                <EditorTool label="表格" onClick={insertTable}>
                  <Table2 className="size-4" />
                </EditorTool>
                <EditorTool label="分隔线" onClick={() => replaceSelection("\n\n---\n\n")}>
                  <Minus className="size-4" />
                </EditorTool>
                <ToolDivider />
                <EditorTool label="行内公式" onClick={() => replaceSelection("$", "$", "E=mc^2")}>
                  <Sigma className="size-4" />
                </EditorTool>
                <EditorTool
                  label="块级公式"
                  onClick={() => replaceSelection("\n$$\n", "\n$$\n", "E=mc^2")}
                >
                  <span className="font-serif text-sm font-semibold">∑</span>
                </EditorTool>
                <EditorTool label="Emoji 短码" onClick={() => replaceSelection(":", ":", "smile")}>
                  <Smile className="size-4" />
                </EditorTool>
                <EditorTool label="脚注（含定义）" onClick={insertFootnote}>
                  <span className="text-[11px] font-semibold">[1]</span>
                </EditorTool>
                <EditorTool label="清除所选格式" onClick={clearFormatting}>
                  <RemoveFormatting className="size-4" />
                </EditorTool>
              </>
            ) : null}

            <div className="ml-auto flex items-center gap-1">
              <EditorTool label="搜索（Ctrl/Cmd+F）" onClick={search.openSearch}>
                <Search className="size-4" />
              </EditorTool>
              <ToolDivider />
              <EditorTool
                label="撤销（Ctrl/Cmd+Z）"
                onClick={undo}
                disabled={!historyState.canUndo}
              >
                <Undo2 className="size-4" />
              </EditorTool>
              <EditorTool
                label="重做（Ctrl/Cmd+Shift+Z）"
                onClick={redo}
                disabled={!historyState.canRedo}
              >
                <Redo2 className="size-4" />
              </EditorTool>
              <EditorTool
                label={wrap ? "关闭自动换行" : "开启自动换行"}
                onClick={() => setWrap(!wrap)}
              >
                <WrapText className={cn("size-4", wrap && "text-primary")} />
              </EditorTool>
              <EditorTool label="恢复打开时的内容" onClick={resetContent}>
                <RotateCcw className="size-4" />
              </EditorTool>
              {markdown ? (
                <>
                  <button
                    type="button"
                    onClick={() => setSyncScroll((value) => !value)}
                    aria-pressed={syncScroll}
                    className={cn(
                      "ml-1 inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] transition-colors",
                      syncScroll
                        ? "border-primary/40 bg-primary-soft text-primary"
                        : "border-border bg-surface text-muted hover:text-foreground",
                    )}
                  >
                    <ArrowUpDown className="size-3.5" />
                    同步滚动
                  </button>
                  <div className="ml-1 flex rounded-lg border border-border bg-surface p-0.5">
                    {(
                      [
                        ["split", "分栏"],
                        ["edit", "编辑"],
                        ["preview", "预览"],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setMode(value)}
                        className={cn(
                          "rounded-md px-2 py-1 text-xs transition-colors",
                          mode === value
                            ? "bg-primary text-white shadow-sm"
                            : "text-muted hover:text-foreground",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              ) : codeFile ? (
                <div className="ml-1 flex rounded-lg border border-border bg-surface p-0.5">
                  {(
                    [
                      ["edit", "编辑"],
                      ["preview", "代码预览"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setMode(value)}
                      className={cn(
                        "rounded-md px-2 py-1 text-xs transition-colors",
                        mode === value
                          ? "bg-primary text-white shadow-sm"
                          : "text-muted hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="ml-1 rounded-md border border-border bg-surface px-2 py-1 text-[11px] text-muted">
                  {fileExtension(item.name).toUpperCase() || "TEXT"}
                </span>
              )}
            </div>
          </div>

          {search.open ? (
            <DocumentSearchBar
              inputRef={search.inputRef}
              term={search.term}
              onTermChange={search.setTerm}
              active={search.active}
              total={search.matches.length}
              truncated={search.truncated}
              onNext={search.next}
              onPrev={search.prev}
              onClose={search.closeSearch}
            />
          ) : null}

          <div className="min-h-0 flex-1">
            {mode === "preview" && codeFile && !markdown ? (
              <div className="h-full min-h-0 p-3">
                <CodePreview content={content} filename={item.name} className="h-full" />
              </div>
            ) : mode === "preview" && markdown ? (
              <div className="thin-scrollbar h-full overflow-auto bg-surface px-6 py-5">
                <MarkdownContent content={content} />
              </div>
            ) : mode === "split" && markdown ? (
              <div className="grid h-full min-h-0 grid-rows-2 lg:grid-cols-2 lg:grid-rows-1">
                <div className="relative min-h-0">
                  <textarea
                    ref={textareaRef}
                    value={content}
                    onChange={(event) => updateContent(event.target.value)}
                    onKeyDown={handleEditorKeyDown}
                    onScroll={syncPreviewScroll}
                    spellCheck={false}
                    className={cn(
                      "thin-scrollbar h-full min-h-0 w-full resize-none border-0 bg-surface p-4 font-mono text-[13px] leading-6 text-foreground outline-none",
                      wrap ? "whitespace-pre-wrap" : "whitespace-pre",
                    )}
                  />
                  {search.open ? (
                    <DocumentSearchHighlights
                      content={content}
                      matches={search.matches}
                      active={search.active}
                      wrap={wrap}
                      containerRef={searchHighlightRef}
                    />
                  ) : null}
                </div>
                <div
                  ref={previewScrollRef}
                  className="thin-scrollbar h-full min-h-0 overflow-auto border-t border-border bg-surface px-5 py-4 lg:border-l lg:border-t-0"
                >
                  <MarkdownContent content={content} />
                </div>
              </div>
            ) : (
              <div className="relative h-full min-h-0">
                <textarea
                  ref={textareaRef}
                  value={content}
                  onChange={(event) => updateContent(event.target.value)}
                  onKeyDown={handleEditorKeyDown}
                  onScroll={syncPreviewScroll}
                  spellCheck={false}
                  className={cn(
                    "thin-scrollbar h-full min-h-0 w-full resize-none border-0 bg-surface p-4 font-mono text-[13px] leading-6 text-foreground outline-none",
                    wrap ? "whitespace-pre-wrap" : "whitespace-pre",
                  )}
                />
                {search.open ? (
                  <DocumentSearchHighlights
                    content={content}
                    matches={search.matches}
                    active={search.active}
                    wrap={wrap}
                    containerRef={searchHighlightRef}
                  />
                ) : null}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction === "reset" ? "恢复初始内容" : "关闭编辑器"}
        message={
          confirmAction === "reset" ? "确认要恢复初始内容吗？" : "确认要关闭当前文件编辑吗？"
        }
        description={
          confirmAction === "reset"
            ? "当前修改将被打开时的内容替换，此操作仍可撤销。"
            : "当前修改尚未保存，关闭后本次修改将丢失。"
        }
        confirmText={confirmAction === "reset" ? "恢复内容" : "放弃修改并关闭"}
        tone={confirmAction === "reset" ? "primary" : "danger"}
        onConfirm={runConfirmedAction}
        onCancel={() => setConfirmAction(null)}
      />
    </Modal>
  );
}
