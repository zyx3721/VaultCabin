import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { listRecentFiles } from "@/server/services/files";

export const GET = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const url = new URL(request.url);
  const limit = Number(url.searchParams.get("limit") ?? 50) || 50;
  return ok({ items: await listRecentFiles(user.id, limit) });
});