"use client";

import { Check, Download, FileDown } from "lucide-react";
import { useMemo, useState } from "react";
import { Button, Input, Modal } from "@/components/ui";
import { SelectMenu } from "@/components/ui/select-menu";
import { useToast } from "@/components/ui/toast";
import {
  AUDIT_EXPORT_FIELDS,
  AUDIT_EXPORT_FORMATS,
  type AuditExportFieldId,
  type AuditExportFormat,
} from "@/lib/audit-export-fields";

function localTimestamp(): string {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}${pad(date.getHours())}${pad(date.getMinutes())}`;
}

function sanitizeFileName(value: string): string {
  const printable = Array.from(value)
    .filter((char) => (char.codePointAt(0) ?? 0) >= 32)
    .join("");
  const cleaned = printable
    .trim()
    .replace(/[<>:"/\\|?*]+/g, "-")
    .replace(/\s+/g, "-");
  return cleaned || `审计日志-${localTimestamp()}`;
}

export function AuditExportDialog({
  open,
  onClose,
  total,
  filters,
}: {
  open: boolean;
  onClose: () => void;
  total: number;
  filters: Record<string, string>;
}) {
  const toast = useToast();
  const [format, setFormat] = useState<AuditExportFormat>("xlsx");
  const [filename, setFilename] = useState(`审计日志-${localTimestamp()}`);
  const [selected, setSelected] = useState<AuditExportFieldId[]>(
    AUDIT_EXPORT_FIELDS.map((field) => field.id),
  );

  const selectedFields = useMemo(
    () => AUDIT_EXPORT_FIELDS.filter((field) => selected.includes(field.id)),
    [selected],
  );
  const allSelected = selectedFields.length === AUDIT_EXPORT_FIELDS.length;
  const previewName = `${sanitizeFileName(filename)}.${format}`;

  const toggleField = (id: AuditExportFieldId) => {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const toggleAll = () => {
    setSelected(
      allSelected ? [] : AUDIT_EXPORT_FIELDS.map((field) => field.id),
    );
  };

  const handleExport = () => {
    if (selectedFields.length === 0) {
      toast.error("请选择至少一个导出字段");
      return;
    }
    const params = new URLSearchParams(filters);
    params.set("format", format);
    params.set("fields", selectedFields.map((field) => field.id).join(","));
    params.set("name", sanitizeFileName(filename));
    const anchor = document.createElement("a");
    anchor.href = `/api/admin/audit/export?${params.toString()}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    toast.success(`已开始导出 ${total} 条审计日志`);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="导出审计日志"
      description={`将当前筛选后的 ${total} 条审计日志进行导出`}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" onClick={handleExport}>
            <Download className="size-4" />
            导出
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
          <Input
            label="导出名称"
            value={filename}
            onChange={(event) => setFilename(event.target.value)}
          />
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-foreground">扩展名</p>
            <SelectMenu
              ariaLabel="导出格式"
              value={format}
              onChange={(value) => setFormat(value as AuditExportFormat)}
              options={AUDIT_EXPORT_FORMATS.map((item) => ({
                value: item.id,
                label: item.label,
              }))}
              className="h-10 w-full"
            />
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-border bg-surface-muted/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-foreground">导出字段</p>
              <p className="mt-1 text-xs text-muted">默认导出全部字段，可按需取消</p>
            </div>
            <Button variant="secondary" size="sm" onClick={toggleAll}>
              {allSelected ? "取消全选" : "全选"}
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {AUDIT_EXPORT_FIELDS.map((field) => {
              const active = selected.includes(field.id);
              return (
                <button
                  key={field.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleField(field.id)}
                  className={
                    active
                      ? "flex h-10 min-w-0 items-center gap-2 rounded-lg border border-primary/40 bg-primary-soft px-3 text-left text-sm text-primary"
                      : "flex h-10 min-w-0 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-left text-sm text-muted transition-colors hover:text-foreground"
                  }
                >
                  <span
                    className={
                      active
                        ? "flex size-4 shrink-0 items-center justify-center rounded border border-primary bg-primary text-white"
                        : "flex size-4 shrink-0 items-center justify-center rounded border border-border"
                    }
                  >
                    {active ? <Check className="size-3" /> : null}
                  </span>
                  <span className="truncate">{field.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-lg border border-border bg-surface-muted px-3 py-3 text-sm text-muted">
          <FileDown className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{previewName}</span>
          <span className="shrink-0 text-xs">
            {selectedFields.length}/{AUDIT_EXPORT_FIELDS.length} 列
          </span>
        </div>
      </div>
    </Modal>
  );
}