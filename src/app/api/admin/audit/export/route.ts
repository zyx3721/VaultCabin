import { requireAdmin } from "@/server/auth/session";
import { audit } from "@/server/audit";
import { apiRoute } from "@/server/http/response";
import { listAuditLogs } from "@/server/services/users";

function parseDate(value: string | null): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  // 防止以公式字符开头的单元格在 Excel 中被执行。
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const GET = apiRoute(async (request: Request) => {
  const admin = await requireAdmin();
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || undefined;
  const query = url.searchParams.get("q")?.trim() || undefined;
  const from = parseDate(url.searchParams.get("from"));
  const to = parseDate(url.searchParams.get("to"));

  const { rows } = await listAuditLogs(1, 5000, action, query, from, to);
  const header = ["时间", "用户", "邮箱", "动作", "资源类型", "资源ID", "IP", "User-Agent", "Metadata"];
  const lines = rows.map((row) =>
    [
      row.createdAt instanceof Date ? row.createdAt.toISOString() : row.createdAt,
      row.user?.name ?? "",
      row.user?.email ?? "",
      row.action,
      row.resourceType,
      row.resourceId ?? "",
      row.ip ?? "",
      row.userAgent ?? "",
      row.metadata ?? "",
    ]
      .map(csvCell)
      .join(","),
  );
  const csv = `\uFEFF${[header.map(csvCell).join(","), ...lines].join("\r\n")}`;

  await audit({
    userId: admin.id,
    action: "admin.audit.export",
    resourceType: "audit",
    metadata: { count: rows.length, action, query, from, to },
  });

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="vaultcabin-audit-${Date.now()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
