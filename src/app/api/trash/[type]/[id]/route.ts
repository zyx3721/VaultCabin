import { requireUser } from "@/server/auth/session";
import { Errors } from "@/server/http/errors";
import { apiRoute, ok } from "@/server/http/response";
import { purgeFile, purgeFolder } from "@/server/services/trash";

export const DELETE = apiRoute(
  async (
    _request: Request,
    context: { params: Promise<{ type: string; id: string }> },
  ) => {
    const user = await requireUser();
    const { type, id } = await context.params;

    if (type === "file") {
      await purgeFile(user.id, id);
    } else if (type === "folder") {
      await purgeFolder(user.id, id);
    } else {
      throw Errors.invalid("未知的资源类型");
    }

    return ok({ success: true });
  },
);