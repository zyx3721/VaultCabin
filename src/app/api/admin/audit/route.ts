import { requireAdmin } from "@/server/auth/session";
import { audit } from "@/server/audit";
import { apiRoute, ok } from "@/server/http/response";
import { clearAuditLogs, listAuditLogs } from "@/server/services/users";

function parseDate(value: string | null): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export const GET = apiRoute(async (request: Request) => {
  await requireAdmin();
  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(10, Number(url.searchParams.get("pageSize") ?? 20) || 20));
  const action = url.searchParams.get("action") || undefined;
  const query = url.searchParams.get("q")?.trim() || undefined;
  const from = parseDate(url.searchParams.get("from"));
  const to = parseDate(url.searchParams.get("to"));

  return ok(await listAuditLogs(page, pageSize, action, query, from, to));
});

export const DELETE = apiRoute(async (request: Request) => {
  const admin = await requireAdmin();
  const url = new URL(request.url);
  const action = url.searchParams.get("action") || undefined;
  const query = url.searchParams.get("q")?.trim() || undefined;
  const from = parseDate(url.searchParams.get("from"));
  const to = parseDate(url.searchParams.get("to"));

  const deleted = await clearAuditLogs(action, query, from, to);
  await audit({
    userId: admin.id,
    action: "admin.audit.clear",
    resourceType: "audit",
    metadata: { deleted, action, query, from, to },
  });
  return ok({ deleted });
});