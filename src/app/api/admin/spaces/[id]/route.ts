import { requireAdmin } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { deleteSpace } from "@/server/services/spaces";

export const DELETE = apiRoute(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const admin = await requireAdmin();
    const { id } = await context.params;
    return ok(await deleteSpace(admin.id, id, { allowAdmin: true }));
  },
);