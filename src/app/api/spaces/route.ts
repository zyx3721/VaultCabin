import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { getSpacesOverview } from "@/server/services/spaces";

export const GET = apiRoute(async () => {
  const user = await requireUser();
  return ok(await getSpacesOverview(user.id));
});
