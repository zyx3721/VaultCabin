import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { abortUpload, getUploadSession } from "@/server/services/uploads";

export const GET = apiRoute(
  async (_request: Request, context: { params: Promise<{ uploadId: string }> }) => {
    const user = await requireUser();
    const { uploadId } = await context.params;
    return ok(await getUploadSession(user.id, uploadId));
  },
);

export const DELETE = apiRoute(
  async (_request: Request, context: { params: Promise<{ uploadId: string }> }) => {
    const user = await requireUser();
    const { uploadId } = await context.params;
    await abortUpload(user.id, uploadId);
    return ok({ success: true });
  },
);