import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import {
  clearNotifications,
  listNotifications,
} from "@/server/services/notifications";

export const GET = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const url = new URL(request.url);
  const limit = Number(url.searchParams.get("limit") ?? 20) || 20;
  return ok(await listNotifications(user.id, limit));
});

export const DELETE = apiRoute(async () => {
  const user = await requireUser();
  await clearNotifications(user.id);
  return ok({ success: true });
});