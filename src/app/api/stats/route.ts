import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { getUserStats } from "@/server/services/files";

export const GET = apiRoute(async () => {
  const user = await requireUser();
  const stats = await getUserStats(user.id);
  return ok({
    ...stats,
    quotaBytes: user.quotaBytes,
    usedBytes: user.usedBytes,
  });
});