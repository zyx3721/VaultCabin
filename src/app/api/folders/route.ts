import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { createFolder } from "@/server/services/files";
import { resolveScope } from "@/server/services/spaces";

const schema = z.object({
  name: z.string().min(1, "请输入文件夹名称").max(255),
  parentId: z.string().nullable().optional(),
  spaceId: z.string().nullable().optional(),
});

export const POST = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const input = schema.parse(await request.json());
  const scope = await resolveScope(user.id, input.spaceId ?? null);
  const folder = await createFolder(scope, {
    name: input.name,
    parentId: input.parentId ?? null,
  });
  return ok(folder, { status: 201 });
});