import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { restoreFileVersion } from "@/server/services/versions";

export const POST = apiRoute(
  async (
    _request: Request,
    context: { params: Promise<{ id: string; versionId: string }> },
  ) => {
    const user = await requireUser();
    const { id, versionId } = await context.params;
    const file = await restoreFileVersion(user.id, id, versionId);
    return ok({ fileId: file.id, version: file.currentVersion });
  },
);