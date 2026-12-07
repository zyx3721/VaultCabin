import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { listFileVersions } from "@/server/services/versions";

export const GET = apiRoute(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    return ok(await listFileVersions(user.id, id));
  },
);