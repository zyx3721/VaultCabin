import { NextResponse } from "next/server";
import { getWecomProvider, isWecomReady } from "@/server/services/auth-config";
import { buildWecomAuthorizeUrl, signWecomState } from "@/server/auth/wecom";
import { AppError } from "@/server/http/errors";
import { requestOrigin } from "@/server/http/origin";
import { apiRoute } from "@/server/http/response";

export const GET = apiRoute(async (request: Request) => {
  const provider = await getWecomProvider();
  if (!isWecomReady(provider)) {
    throw new AppError("WECOM_NOT_CONFIGURED", "企业微信登录未启用或配置不完整", 400);
  }

  const origin = requestOrigin(request);
  const redirectUri =
    provider.config.redirectUri || `${origin}/api/auth/wecom/callback`;
  const url = buildWecomAuthorizeUrl({
    corpid: provider.config.corpid,
    agentid: provider.config.agentid,
    redirectUri,
    state: signWecomState({ purpose: "login" }),
  });

  return NextResponse.redirect(url, 302);
});
