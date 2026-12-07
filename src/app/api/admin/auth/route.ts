import { requireAdmin } from "@/server/auth/session";
import { getAdminAuthSettings } from "@/server/services/auth-config";
import { apiRoute, ok } from "@/server/http/response";

export const GET = apiRoute(async () => {
  await requireAdmin();
  return ok(await getAdminAuthSettings());
});
