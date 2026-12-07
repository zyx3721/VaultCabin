import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { createSpace, getUserSpaces } from "@/server/services/spaces";

const schema = z.object({
  name: z.string().min(1, "请输入空间名称").max(60, "空间名称不能超过 60 个字符"),
});

export const GET = apiRoute(async () => {
  const user = await requireUser();
  return ok({ spaces: await getUserSpaces(user.id) });
});

export const POST = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const input = schema.parse(await request.json());
  return ok(await createSpace(user.id, input.name), { status: 201 });
});