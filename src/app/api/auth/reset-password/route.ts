import { z } from "zod";
import { audit } from "@/server/audit";
import { resetPasswordWithToken } from "@/server/auth/password-reset";
import { apiRoute, ok } from "@/server/http/response";

const schema = z.object({
  token: z.string().trim().min(1, "重置令牌不能为空").max(256),
  password: z.string().min(8, "密码至少 8 位").max(128),
});

export const POST = apiRoute(async (request: Request) => {
  const input = schema.parse(await request.json());
  const result = await resetPasswordWithToken(input);

  await audit({
    userId: result.userId,
    action: "auth.password.reset",
    resourceType: "user",
    resourceId: result.userId,
  });

  return ok({ success: true });
});
