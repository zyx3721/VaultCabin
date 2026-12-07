import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { markAllNotificationsRead } from "@/server/services/notifications";

export const POST = apiRoute(async () => {
  const user = await requireUser();
  await markAllNotificationsRead(user.id);
  return ok({ success: true });
});