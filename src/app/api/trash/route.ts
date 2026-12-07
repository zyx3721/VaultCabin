import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { resolveScope } from "@/server/services/spaces";
import { emptyTrash, listTrash } from "@/server/services/trash";

export const GET = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const url = new URL(request.url);
  const scope = await resolveScope(user.id, url.searchParams.get("spaceId") || null);
  return ok(await listTrash(scope));
});

export const DELETE = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const url = new URL(request.url);
  const scope = await resolveScope(user.id, url.searchParams.get("spaceId") || null);
  await emptyTrash(scope);
  return ok({ success: true });
});