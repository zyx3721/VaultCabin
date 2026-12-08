import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import { apiRoute, ok } from "@/server/http/response";
import { setDefaultSpace } from "@/server/services/spaces";

const schema = z.object({
  spaceId: z.string().trim().min(1, "空间 ID 不能为空").nullable(),
});

export const PATCH = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const input = schema.parse(await request.json());
  return ok(await setDefaultSpace(user.id, input.spaceId));
});
