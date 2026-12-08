import { requireAdmin } from "@/server/auth/session";
import { audit } from "@/server/audit";
import { apiRoute } from "@/server/http/response";
import { listAuditLogs } from "@/server/services/users";
import {
  buildAuditExportFile,
  isAuditExportFormat,
  parseAuditExportFields,
  sanitizeAuditExportName,
} from "@/server/services/audit-export";

function parseDate(value: string | null): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

const MAX_EXPORT_ROWS = 10000;

export const GET = apiRoute(async (request: Request) => {
  const admin = await requireAdmin();
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || undefined;
  const query = url.searchParams.get("q")?.trim() || undefined;
  const from = parseDate(url.searchParams.get("from"));
  const to = parseDate(url.searchParams.get("to"));
  const formatParam = url.searchParams.get("format");
  const format = isAuditExportFormat(formatParam) ? formatParam : "xlsx";
  const fields = parseAuditExportFields(url.searchParams.get("fields"));
  const filename = sanitizeAuditExportName(url.searchParams.get("name"));

  const { rows } = await listAuditLogs(1, MAX_EXPORT_ROWS, action, query, from, to);
  const file = await buildAuditExportFile(rows, fields, format);

  await audit({
    userId: admin.id,
    action: "admin.audit.export",
    resourceType: "audit",
    metadata: { count: rows.length, format, fields, action, query, from, to },
  });

  const encodedName = encodeURIComponent(`${filename}.${file.extension}`);
  return new Response(file.body as unknown as BodyInit, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="vaultcabin-audit-${Date.now()}.${file.extension}"; filename*=UTF-8''${encodedName}`,
      "Cache-Control": "no-store",
    },
  });
});