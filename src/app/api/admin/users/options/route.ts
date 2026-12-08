import { requireAdmin } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { listUserOptions } from "@/server/services/users";

export const GET = apiRoute(async () => {
  await requireAdmin();
  return ok({ users: await listUserOptions() });
});
