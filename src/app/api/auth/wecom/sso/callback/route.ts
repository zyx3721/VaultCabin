import { z } from "zod";
import { audit } from "@/server/audit";
import { setSessionCookie, getSessionUser } from "@/server/auth/session";
import { verifyWecomSsoTicket, WecomSsoError } from "@/server/auth/wecom-sso";
import { prisma } from "@/server/db/client";
import { AppError } from "@/server/http/errors";
import { apiRoute, ok } from "@/server/http/response";
import { getWecomProvider, isWecomReady } from "@/server/services/auth-config";

const schema = z.object({
  ticket: z.string().trim().min(1, "缺少统一认证中心登录凭证"),
});

/** 统一认证中心回跳：已登录时绑定，未登录时按绑定关系登录。 */
export const POST = apiRoute(async (request: Request) => {
  const input = schema.parse(await request.json());
  const provider = await getWecomProvider();
  if (!isWecomReady(provider) || provider.config.authMode !== "sso") {
    throw new AppError("WECOM_SSO_NOT_CONFIGURED", "企业微信统一认证未启用或配置不完整", 400);
  }

  let verified: { userId: string; name: string | null };
  try {
    verified = await verifyWecomSsoTicket({
      baseUrl: provider.config.ssoBaseUrl,
      appId: provider.config.ssoAppID,
      appSecret: provider.secrets.ssoAppSecret ?? "",
      ticket: input.ticket,
    });
  } catch (error) {
    throw new AppError(
      "WECOM_SSO_FAILED",
      error instanceof WecomSsoError ? error.message : "统一认证中心登录失败",
      401,
    );
  }

  const current = await getSessionUser();
  if (current) {
    const existing = await prisma.externalIdentity.findUnique({
      where: {
        provider_externalId: { provider: "wecom", externalId: verified.userId },
      },
    });
    if (existing && existing.userId !== current.id) {
      throw new AppError("WECOM_ALREADY_BOUND", "该企业微信账号已绑定其他平台账号", 409);
    }

    const own = await prisma.externalIdentity.findUnique({
      where: { provider_userId: { provider: "wecom", userId: current.id } },
    });
    if (own) {
      if (own.externalId !== verified.userId) {
        await prisma.externalIdentity.update({
          where: { id: own.id },
          data: { externalId: verified.userId },
        });
      }
    } else {
      await prisma.externalIdentity.create({
        data: { provider: "wecom", externalId: verified.userId, userId: current.id },
      });
    }

    await audit({
      userId: current.id,
      action: "auth.wecom.bind",
      resourceType: "user",
      resourceId: current.id,
      metadata: { wecomUserId: verified.userId, mode: "sso" },
    });
    return ok({ success: true, mode: "bind" as const });
  }

  const identity = await prisma.externalIdentity.findUnique({
    where: { provider_externalId: { provider: "wecom", externalId: verified.userId } },
    include: { user: true },
  });
  if (!identity) {
    throw new AppError(
      "WECOM_NOT_BOUND",
      "该企业微信账号尚未绑定平台账号，请先使用账号密码登录并在设置中绑定",
      401,
    );
  }
  if (identity.user.status !== "active") {
    throw new AppError("ACCOUNT_DISABLED", "账号已被禁用，请联系管理员", 403);
  }

  await setSessionCookie(identity.user.id, identity.user.tokenVersion);
  await audit({
    userId: identity.user.id,
    action: "auth.login.wecom",
    resourceType: "session",
    resourceId: identity.user.id,
    metadata: { wecomUserId: verified.userId, mode: "sso" },
  });

  return ok({ success: true, mode: "login" as const });
});
