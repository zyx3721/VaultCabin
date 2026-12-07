import { requireAdmin } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { listAdminSpaces } from "@/server/services/admin-spaces";

export const GET = apiRoute(async () => {
  await requireAdmin();
  return ok({ spaces: await listAdminSpaces() });
});