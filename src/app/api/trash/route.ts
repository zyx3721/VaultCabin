import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { resolveScope } from "@/server/services/spaces";
import { emptyTrash, listTrash } from "@/server/services/trash";

export const GET = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const url = new URL(request.url);
  const scope = await resolveScope(user.id, url.searchParams.get("spaceId") || null);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? 20) || 20));
  return ok(await listTrash(scope, { page, pageSize }));
});

export const DELETE = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const url = new URL(request.url);
  const scope = await resolveScope(user.id, url.searchParams.get("spaceId") || null);
  await emptyTrash(scope);
  return ok({ success: true });
});