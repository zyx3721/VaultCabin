import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { listSpaceShares } from "@/server/services/shares";

export const GET = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get("page") ?? 1) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? 20) || 20));
    return ok(await listSpaceShares(user.id, id, { page, pageSize }));
  },
);