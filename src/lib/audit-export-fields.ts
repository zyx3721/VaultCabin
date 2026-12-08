export const AUDIT_EXPORT_FIELDS = [
  { id: "time", label: "时间" },
  { id: "user", label: "用户" },
  { id: "email", label: "邮箱" },
  { id: "action", label: "动作" },
  { id: "resourceType", label: "资源类型" },
  { id: "resourceId", label: "资源ID" },
  { id: "ip", label: "来源 IP" },
  { id: "userAgent", label: "User-Agent" },
  { id: "metadata", label: "详情" },
] as const;

export type AuditExportFieldId = (typeof AUDIT_EXPORT_FIELDS)[number]["id"];

export const AUDIT_EXPORT_FORMATS = [
  { id: "xlsx", label: "XLSX" },
  { id: "xls", label: "XLS" },
  { id: "csv", label: "CSV" },
  { id: "txt", label: "TXT" },
] as const;

export type AuditExportFormat = (typeof AUDIT_EXPORT_FORMATS)[number]["id"];