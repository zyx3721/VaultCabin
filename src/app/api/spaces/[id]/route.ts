import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { deleteSpace, renameSpace } from "@/server/services/spaces";

const schema = z.object({
  name: z.string().min(1, "请输入空间名称").max(60, "空间名称不能超过 60 个字符"),
});

export const PATCH = apiRoute(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    const input = schema.parse(await request.json());
    return ok(await renameSpace(user.id, id, input.name));
  },
);

export const DELETE = apiRoute(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const user = await requireUser();
    const { id } = await context.params;
    return ok(await deleteSpace(user.id, id));
  },
);