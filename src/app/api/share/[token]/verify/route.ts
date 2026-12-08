import { z } from "zod";
import { audit } from "@/server/audit";
import { SHARE_TTL_SECONDS, signShareAccess } from "@/server/auth/session";
import { AppError } from "@/server/http/errors";
import { apiRoute, ok } from "@/server/http/response";
import { getShareOrThrow, verifySharePassword } from "@/server/services/shares";

const schema = z.object({
  password: z.string().min(1, "请输入提取码").max(32),
});

export const POST = apiRoute(
  async (request: Request, context: { params: Promise<{ token: string }> }) => {
    const { token } = await context.params;
    const { password } = schema.parse(await request.json());
    const share = await getShareOrThrow(token);

    if (!(await verifySharePassword(share, password))) {
      await audit({
        action: "share.verify.failed",
        resourceType: "share",
        resourceId: share.id,
      });
      throw new AppError("INVALID_SHARE_CODE", "提取码不正确", 401);
    }

    return ok({
      accessToken: await signShareAccess(share.id),
      expiresAt: new Date(Date.now() + SHARE_TTL_SECONDS * 1000).toISOString(),
    });
  },
);