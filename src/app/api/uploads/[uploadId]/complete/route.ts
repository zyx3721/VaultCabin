import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { completeUpload } from "@/server/services/uploads";

export const POST = apiRoute(
  async (_request: Request, context: { params: Promise<{ uploadId: string }> }) => {
    const user = await requireUser();
    const { uploadId } = await context.params;
    return ok(await completeUpload(user.id, uploadId));
  },
);