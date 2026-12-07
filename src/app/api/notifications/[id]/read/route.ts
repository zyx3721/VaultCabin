import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { markNotificationRead } from "@/server/services/notifications";

export const POST = apiRoute(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    await markNotificationRead(user.id, id);
    return ok({ success: true });
  },
);