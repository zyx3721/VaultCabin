import { NextResponse } from "next/server";
import { requireUser } from "@/server/auth/session";
import { buildWecomAuthorizeUrl, signWecomState } from "@/server/auth/wecom";
import { buildWecomSsoLoginUrl } from "@/server/auth/wecom-sso";
import { getWecomProvider, isWecomReady } from "@/server/services/auth-config";
import { requestOrigin } from "@/server/http/origin";
import { apiRoute } from "@/server/http/response";

export const GET = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const provider = await getWecomProvider();
  const origin = requestOrigin(request);

  if (!isWecomReady(provider)) {
    return NextResponse.redirect(new URL("/settings?wecom=not_configured", origin), 302);
  }

  if (provider.config.authMode === "sso") {
    return NextResponse.redirect(
      buildWecomSsoLoginUrl(provider.config.ssoBaseUrl, provider.config.ssoAppID),
      302,
    );
  }

  const redirectUri =
    provider.config.redirectUri || `${origin}/api/auth/wecom/callback`;
  const url = buildWecomAuthorizeUrl({
    corpid: provider.config.corpid,
    agentid: provider.config.agentid,
    redirectUri,
    state: signWecomState({ purpose: "bind", userId: user.id }),
  });

  return NextResponse.redirect(url, 302);
});
