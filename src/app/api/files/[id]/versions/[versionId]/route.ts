import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { deleteFileVersion } from "@/server/services/versions";

export const DELETE = apiRoute(
  async (_request: Request, context: { params: Promise<{ id: string; versionId: string }> }) => {
    const user = await requireUser();
    const { id, versionId } = await context.params;
    await deleteFileVersion(user.id, id, versionId);
    return ok({ success: true });
  },
);
