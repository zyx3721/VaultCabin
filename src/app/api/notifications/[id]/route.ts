import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { deleteNotification } from "@/server/services/notifications";

export const DELETE = apiRoute(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    await deleteNotification(user.id, id);
    return ok({ success: true });
  },
);
