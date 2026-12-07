import { getWecomProvider, isWecomReady } from "@/server/services/auth-config";
import { buildWecomAuthorizeUrl, signWecomState } from "@/server/auth/wecom";
import { buildWecomSsoLoginUrl } from "@/server/auth/wecom-sso";
import { AppError } from "@/server/http/errors";
import { requestOrigin } from "@/server/http/origin";
import { apiRoute, ok } from "@/server/http/response";

export const GET = apiRoute(async (request: Request) => {
  const provider = await getWecomProvider();
  if (!isWecomReady(provider)) {
    throw new AppError("WECOM_NOT_CONFIGURED", "企业微信登录未启用或配置不完整", 400);
  }

  if (provider.config.authMode === "sso") {
    const iframeUrl = buildWecomSsoLoginUrl(
      provider.config.ssoBaseUrl,
      provider.config.ssoAppID,
    );
    return ok({
      name: provider.config.name || "企业微信",
      state: "",
      url: iframeUrl,
      embed: {
        auth_mode: "sso" as const,
        iframe_url: iframeUrl,
        callback_path: "/sso/callback",
      },
    });
  }

  const origin = requestOrigin(request);
  const redirectUri =
    provider.config.redirectUri || `${origin}/api/auth/wecom/callback`;
  const state = signWecomState({ purpose: "login" });
  const url = buildWecomAuthorizeUrl({
    corpid: provider.config.corpid,
    agentid: provider.config.agentid,
    redirectUri,
    state,
  });

  return ok({
    name: provider.config.name || "企业微信",
    state,
    url,
    embed: {
      auth_mode: "direct" as const,
      appid: provider.config.corpid,
      agentid: provider.config.agentid,
      redirectUri,
    },
  });
});

export const dynamic = "force-dynamic";
