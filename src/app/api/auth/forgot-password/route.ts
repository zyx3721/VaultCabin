import { z } from "zod";
import { audit } from "@/server/audit";
import { requestPasswordReset } from "@/server/auth/password-reset";
import { requestOrigin } from "@/server/http/origin";
import { getRequestIp } from "@/server/http/request-ip";
import { apiRoute, ok } from "@/server/http/response";

const schema = z.object({
  identifier: z.string().trim().min(1, "请输入用户名或邮箱").max(128),
});

export const POST = apiRoute(async (request: Request) => {
  const input = schema.parse(await request.json());
  const origin = requestOrigin(request);
  const result = await requestPasswordReset({
    identifier: input.identifier,
    origin,
    ip: getRequestIp(request.headers),
  });

  if (result.userId) {
    await audit({
      userId: result.userId,
      action: "auth.password.reset.request",
      resourceType: "user",
      resourceId: result.userId,
      metadata: { identifier: input.identifier, sent: result.sent },
    });
  }

  return ok({ submitted: true });
});
