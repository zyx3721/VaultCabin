import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { batchTrashAction } from "@/server/services/trash";

const schema = z.object({
  action: z.enum(["restore", "purge"]),
  items: z
    .array(
      z.object({
        type: z.enum(["file", "folder"]),
        id: z.string().min(1),
      }),
    )
    .min(1, "请选择要操作的内容")
    .max(100, "单次最多操作 100 项"),
});

export const POST = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const input = schema.parse(await request.json());
  return ok(await batchTrashAction(user.id, input.action, input.items));
});
