import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { listFolderChildren } from "@/server/services/files";
import { resolveScope } from "@/server/services/spaces";

/** 文件夹树懒加载：按 parentId 返回直接子文件夹。 */
export const GET = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const url = new URL(request.url);
  const parentId = url.searchParams.get("parentId") || null;
  const scope = await resolveScope(user.id, url.searchParams.get("spaceId") || null);
  return ok({ folders: await listFolderChildren(scope, parentId) });
});