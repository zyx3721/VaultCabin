"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

type DirectEmbed = {
  auth_mode: "direct";
  appid: string;
  agentid: string;
  redirectUri: string;
};

type SsoEmbed = {
  auth_mode: "sso";
  iframe_url: string;
  callback_path: string;
};

type AuthorizeResponse = {
  name: string;
  state: string;
  url: string;
  embed: DirectEmbed | SsoEmbed;
};

export type WecomLoginPayload =
  | { authMode: "direct"; code: string; state: string }
  | { authMode: "sso"; ticket: string };

/**
 * 企业微信扫码登录：
 * - direct：使用 @wecom/jssdk 在卡片内渲染官方二维码；
 * - sso：内嵌统一认证中心，回跳到本应用专用回调页后读取一次性 ticket。
 */
export function WecomQrLogin({
  onSuccess,
}: {
  onSuccess: (payload: WecomLoginPayload) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const onSuccessRef = useRef(onSuccess);
  const handledRef = useRef(false);
  const [embed, setEmbed] = useState<DirectEmbed | SsoEmbed | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
  }, [onSuccess]);

  useEffect(() => {
    let cancelled = false;
    let instance: { el?: HTMLIFrameElement; unmount(): void } | null = null;

    void (async () => {
      try {
        const config = await api.get<AuthorizeResponse>("/api/auth/wecom/authorize");
        if (cancelled) return;
        setEmbed(config.embed);

        if (config.embed.auth_mode === "sso") {
          setLoading(false);
          return;
        }

        const ww = await import("@wecom/jssdk");
        if (cancelled || !hostRef.current) return;

        instance = ww.createWWLoginPanel({
          el: hostRef.current,
          params: {
            login_type: ww.WWLoginType.corpApp,
            appid: config.embed.appid,
            agentid: config.embed.agentid,
            redirect_uri: config.embed.redirectUri,
            state: config.state,
            redirect_type: ww.WWLoginRedirectType.callback,
            panel_size: ww.WWLoginPanelSizeType.small,
            color_scheme: ww.ColorScheme.Light,
            lang: ww.WWLoginLangType.zh,
          },
          onLoginSuccess: ({ code }) => {
            if (cancelled || handledRef.current) return;
            handledRef.current = true;
            onSuccessRef.current({ authMode: "direct", code, state: config.state });
          },
        });

        if (instance.el) {
          instance.el.style.width = "100%";
          instance.el.style.height = "360px";
          instance.el.style.border = "0";
          instance.el.style.borderRadius = "12px";
        }
        setLoading(false);
      } catch {
        if (cancelled) return;
        setLoading(false);
        setError("企业微信扫码面板加载失败，请刷新重试");
      }
    })();

    return () => {
      cancelled = true;
      instance?.unmount();
    };
  }, []);

  const handleSsoFrameLoad = () => {
    if (handledRef.current || !embed || embed.auth_mode !== "sso") return;
    const frame = iframeRef.current;
    if (!frame) return;
    let location: Location;
    try {
      location = frame.contentWindow?.location as Location;
    } catch {
      // 认证中心尚未回跳，跨域期间无法读取；回跳本应用后再次 onLoad。
      return;
    }
    if (!location || location.pathname !== embed.callback_path) return;
    const ticket = new URLSearchParams(location.search).get("ticket");
    if (!ticket) return;
    handledRef.current = true;
    onSuccessRef.current({ authMode: "sso", ticket });
  };

  if (error) {
    return (
      <div className="mt-5 rounded-xl border border-border bg-surface-muted/40 p-5 text-center">
        <p className="text-sm text-danger">{error}</p>
        <a
          href="/api/auth/wecom/start"
          className="mt-3 inline-flex h-9 items-center justify-center rounded-lg bg-primary px-3 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
        >
          改用整页扫码登录
        </a>
      </div>
    );
  }

  if (embed?.auth_mode === "sso") {
    return (
      <div className="relative mt-4 min-h-[360px] w-full overflow-hidden rounded-xl border border-border bg-white">
        {loading ? (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted">
            <Loader2 className="size-4 animate-spin" />
            正在加载统一认证中心…
          </div>
        ) : null}
        <iframe
          ref={iframeRef}
          src={embed.iframe_url}
          title="企业微信统一认证中心"
          onLoad={handleSsoFrameLoad}
          className="h-[360px] w-full border-0"
        />
      </div>
    );
  }

  return (
    <div className="relative mt-4 min-h-[360px] w-full overflow-hidden rounded-xl border border-border bg-white">
      {loading ? (
        <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 animate-spin" />
          正在加载企业微信二维码…
        </div>
      ) : null}
      <div ref={hostRef} className="flex w-full justify-center" />
    </div>
  );
}