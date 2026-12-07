import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { deleteShare } from "@/server/services/shares";

export const DELETE = apiRoute(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    await deleteShare(user.id, id);
    return ok({ success: true });
  },
);