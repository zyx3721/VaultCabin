import { NextResponse } from "next/server";
import { buildWecomSsoLoginUrl } from "@/server/auth/wecom-sso";
import { getWecomProvider, isWecomReady } from "@/server/services/auth-config";
import { AppError } from "@/server/http/errors";
import { apiRoute } from "@/server/http/response";

export const GET = apiRoute(async () => {
  const provider = await getWecomProvider();
  if (!isWecomReady(provider) || provider.config.authMode !== "sso") {
    throw new AppError("WECOM_SSO_NOT_CONFIGURED", "企业微信统一认证未启用或配置不完整", 400);
  }
  return NextResponse.redirect(
    buildWecomSsoLoginUrl(provider.config.ssoBaseUrl, provider.config.ssoAppID),
    302,
  );
});

export const dynamic = "force-dynamic";
