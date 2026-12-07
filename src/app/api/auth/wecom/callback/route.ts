import { NextResponse } from "next/server";
import { z } from "zod";
import { audit } from "@/server/audit";
import { setSessionCookie, getSessionUser } from "@/server/auth/session";
import { exchangeWecomCode, verifyWecomState, WecomError } from "@/server/auth/wecom";
import { getWecomProvider, isWecomReady } from "@/server/services/auth-config";
import { prisma } from "@/server/db/client";
import { AppError } from "@/server/http/errors";
import { requestOrigin } from "@/server/http/origin";
import { apiRoute, ok } from "@/server/http/response";

function redirect(request: Request, path: string): NextResponse {
  return NextResponse.redirect(new URL(path, requestOrigin(request)), 302);
}

export const GET = apiRoute(async (request: Request) => {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  if (!code || !state) return redirect(request, "/login?error=wecom_failed");

  const statePayload =
    verifyWecomState(state, "login") ?? verifyWecomState(state, "bind");
  if (!statePayload) return redirect(request, "/login?error=wecom_state_expired");

  const provider = await getWecomProvider();
  if (!isWecomReady(provider)) return redirect(request, "/login?error=wecom_not_configured");

  let wecomUserId: string;
  try {
    const exchanged = await exchangeWecomCode(
      provider.config.corpid,
      provider.secrets.secret ?? "",
      code,
    );
    wecomUserId = exchanged.userId;
  } catch (error) {
    const message = error instanceof WecomError ? error.message : "企业微信扫码登录失败";
    console.error("[wecom] 授权码换取失败", message);
    return redirect(request, "/login?error=wecom_failed");
  }

  if (statePayload.purpose === "bind") {
    const current = await getSessionUser();
    if (!current || current.id !== statePayload.userId) {
      return redirect(request, "/login?error=wecom_bind_session");
    }

    const existing = await prisma.externalIdentity.findUnique({
      where: {
        provider_externalId: { provider: "wecom", externalId: wecomUserId },
      },
    });
    if (existing && existing.userId !== current.id) {
      return redirect(request, "/settings?wecom=bound_other");
    }

    const own = await prisma.externalIdentity.findUnique({
      where: { provider_userId: { provider: "wecom", userId: current.id } },
    });
    if (own) {
      if (own.externalId !== wecomUserId) {
        await prisma.externalIdentity.update({
          where: { id: own.id },
          data: { externalId: wecomUserId },
        });
      }
    } else {
      await prisma.externalIdentity.create({
        data: { provider: "wecom", externalId: wecomUserId, userId: current.id },
      });
    }

    await audit({
      userId: current.id,
      action: "auth.wecom.bind",
      resourceType: "user",
      resourceId: current.id,
    });
    return redirect(request, "/settings?wecom=bound");
  }

  const identity = await prisma.externalIdentity.findUnique({
    where: { provider_externalId: { provider: "wecom", externalId: wecomUserId } },
    include: { user: true },
  });
  if (!identity) {
    return redirect(request, "/login?error=wecom_not_bound");
  }
  if (identity.user.status !== "active") {
    return redirect(request, "/login?error=wecom_disabled");
  }

  await setSessionCookie(identity.user.id, identity.user.tokenVersion);
  await audit({
    userId: identity.user.id,
    action: "auth.login.wecom",
    resourceType: "session",
    resourceId: identity.user.id,
    metadata: { wecomUserId },
  });

  return redirect(request, "/");
});

const callbackSchema = z.object({
  code: z.string().trim().min(1, "缺少企业微信授权码"),
  state: z.string().trim().min(1, "缺少企业微信授权状态"),
});

/** 登录页内嵌扫码面板使用：不跳转，直接完成登录并写入会话。 */
export const POST = apiRoute(async (request: Request) => {
  const input = callbackSchema.parse(await request.json());

  if (!verifyWecomState(input.state, "login")) {
    throw new AppError("WECOM_STATE_EXPIRED", "扫码会话已过期，请重新扫码", 401);
  }

  const provider = await getWecomProvider();
  if (!isWecomReady(provider)) {
    throw new AppError("WECOM_NOT_CONFIGURED", "企业微信登录未启用或配置不完整", 400);
  }

  let wecomUserId: string;
  try {
    const exchanged = await exchangeWecomCode(
      provider.config.corpid,
      provider.secrets.secret ?? "",
      input.code,
    );
    wecomUserId = exchanged.userId;
  } catch (error) {
    throw new AppError(
      "WECOM_LOGIN_FAILED",
      error instanceof WecomError ? error.message : "企业微信扫码登录失败",
      401,
    );
  }

  const identity = await prisma.externalIdentity.findUnique({
    where: { provider_externalId: { provider: "wecom", externalId: wecomUserId } },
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
    metadata: { wecomUserId, embedded: true },
  });

  return ok({ success: true });
});
