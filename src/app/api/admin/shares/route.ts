import { requireAdmin } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { listAdminShares } from "@/server/services/shares";

export const GET = apiRoute(async (request: Request) => {
  await requireAdmin();
  const url = new URL(request.url);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? 20) || 20));
  const query = url.searchParams.get("q")?.trim() || undefined;
  return ok(await listAdminShares({ page, pageSize, query }));
});
