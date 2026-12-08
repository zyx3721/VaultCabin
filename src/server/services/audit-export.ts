import { ACTION_LABELS } from "@/components/admin/audit-labels";
import { formatDate } from "@/lib/format";
import {
  AUDIT_EXPORT_FIELDS,
  type AuditExportFieldId,
  type AuditExportFormat,
} from "@/lib/audit-export-fields";

const FIELD_IDS = new Set<string>(AUDIT_EXPORT_FIELDS.map((field) => field.id));

export type AuditExportRow = {
  createdAt: Date;
  action: string;
  resourceType: string;
  resourceId: string | null;
  ip: string | null;
  userAgent: string | null;
  metadata: string | null;
  user: { name: string; email: string } | null;
};

export type AuditExportFile = {
  body: Uint8Array | string;
  contentType: string;
  extension: AuditExportFormat;
};

export function parseAuditExportFields(raw: string | null): AuditExportFieldId[] {
  if (!raw) return AUDIT_EXPORT_FIELDS.map((field) => field.id);
  const ids = Array.from(
    new Set(
      raw
        .split(",")
        .map((item) => item.trim())
        .filter((item) => FIELD_IDS.has(item)),
    ),
  ) as AuditExportFieldId[];
  return ids.length > 0 ? ids : AUDIT_EXPORT_FIELDS.map((field) => field.id);
}

export function isAuditExportFormat(value: string | null): value is AuditExportFormat {
  return value === "xlsx" || value === "xls" || value === "csv" || value === "txt";
}

export function sanitizeAuditExportName(value: string | null): string {
  const printable = Array.from(value ?? "")
    .filter((char) => (char.codePointAt(0) ?? 0) >= 32)
    .join("");
  const cleaned = printable
    .trim()
    .replace(/[<>:"/\\|?*]+/g, "-")
    .replace(/\s+/g, "-");
  return cleaned || `审计日志-${Date.now()}`;
}

function fieldValue(row: AuditExportRow, id: AuditExportFieldId): string {
  switch (id) {
    case "time":
      return formatDate(row.createdAt);
    case "user":
      return row.user?.name ?? "-";
    case "email":
      return row.user?.email ?? "-";
    case "action":
      return ACTION_LABELS[row.action] ?? row.action;
    case "resourceType":
      return row.resourceType;
    case "resourceId":
      return row.resourceId ?? "-";
    case "ip":
      return row.ip ?? "-";
    case "userAgent":
      return row.userAgent ?? "-";
    case "metadata":
      return row.metadata ?? "-";
  }
}

export function buildAuditExportMatrix(
  rows: AuditExportRow[],
  fields: AuditExportFieldId[],
): string[][] {
  const headers = fields.map(
    (id) => AUDIT_EXPORT_FIELDS.find((field) => field.id === id)?.label ?? id,
  );
  return [headers, ...rows.map((row) => fields.map((id) => fieldValue(row, id)))];
}

function safeText(value: unknown): string {
  const text = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return /^[=+\-@]/.test(text) && text.length > 1 ? `'${text}` : text;
}

function quoteCsv(value: unknown): string {
  const text = safeText(value);
  return !/[",\r\n]/.test(text) ? text : `"${text.replace(/"/g, '""')}"`;
}

function toCsv(matrix: string[][]): string {
  return `\uFEFF${matrix.map((row) => row.map(quoteCsv).join(",")).join("\r\n")}`;
}

function displayWidth(value: string): number {
  return Array.from(value).reduce(
    (width, char) => width + ((char.codePointAt(0) ?? 0) > 0xff ? 2 : 1),
    0,
  );
}

function toFixedWidth(matrix: string[][]): string {
  if (matrix.length === 0) return "\uFEFF";
  const columnCount = matrix.reduce((max, row) => Math.max(max, row.length), 0);
  const widths = Array.from({ length: columnCount }, (_, index) =>
    Math.min(
      72,
      Math.max(6, ...matrix.map((row) => displayWidth(safeText(row[index] ?? "")) + 2)),
    ),
  );
  const starts = widths.map((width, index) =>
    widths.slice(0, index).reduce((total, item) => total + item, 0),
  );
  const lines = matrix.map((row) => {
    let output = "";
    let position = 0;
    row.forEach((value, index) => {
      const target = starts[index] ?? position;
      if (position < target) output += " ".repeat(target - position);
      const text = safeText(value);
      output += text;
      position = target + displayWidth(text);
    });
    return output.trimEnd();
  });
  return `\uFEFF${lines.join("\r\n")}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function toExcelHtml(matrix: string[][]): string {
  const rows = matrix
    .map(
      (row, index) =>
        `<tr>${row
          .map((value) => {
            const text = escapeHtml(safeText(value));
            return index === 0 ? `<th>${text}</th>` : `<td>${text}</td>`;
          })
          .join("")}</tr>`,
    )
    .join("");
  return `\uFEFF<!doctype html><html xmlns:o="urn:schemas-microsoft-com:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><style>table{border-collapse:collapse}td,th{border:1px solid #d9e2ec;padding:4px 8px;text-align:center;vertical-align:middle;font-family:"宋体",SimSun,serif;white-space:nowrap}th{font-weight:700}</style></head><body><table>${rows}</table></body></html>`;
}

async function toXlsx(matrix: string[][]): Promise<Uint8Array> {
  const XLSX = await import("xlsx");
  const sheet = XLSX.utils.aoa_to_sheet(matrix);
  const columnCount = matrix.reduce((max, row) => Math.max(max, row.length), 0);
  sheet["!cols"] = Array.from({ length: columnCount }, (_, index) => ({
    wch: Math.min(
      60,
      Math.max(10, ...matrix.map((row) => displayWidth(safeText(row[index] ?? "")) + 2)),
    ),
  }));
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "审计日志");
  const buffer = XLSX.write(workbook, { bookType: "xlsx", type: "buffer" }) as Buffer;
  return new Uint8Array(buffer);
}

export async function buildAuditExportFile(
  rows: AuditExportRow[],
  fields: AuditExportFieldId[],
  format: AuditExportFormat,
): Promise<AuditExportFile> {
  const matrix = buildAuditExportMatrix(rows, fields);
  if (format === "csv") {
    return { body: toCsv(matrix), contentType: "text/csv; charset=utf-8", extension: format };
  }
  if (format === "txt") {
    return {
      body: toFixedWidth(matrix),
      contentType: "text/plain; charset=utf-8",
      extension: format,
    };
  }
  if (format === "xls") {
    return {
      body: toExcelHtml(matrix),
      contentType: "application/vnd.ms-excel; charset=utf-8",
      extension: format,
    };
  }
  return {
    body: await toXlsx(matrix),
    contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extension: format,
  };
}