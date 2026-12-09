"use client";

import {
  Building2,
  Cloud,
  Eye,
  EyeOff,
  FolderLock,
  HardDrive,
  KeyRound,
  QrCode,
  Share2,
  ShieldCheck,
  UserLock,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { PublicAuthMethods } from "@/lib/types";
import { Button, Input } from "@/components/ui";
import { Tooltip } from "@/components/ui/tooltip";
import { WecomQrLogin, type WecomLoginPayload } from "./wecom-qr-login";

type LoginMethod = "local" | "ldap" | "wecom";

const QUERY_ERRORS: Record<string, string> = {
  wecom_not_bound: "该企业微信账号尚未绑定平台账号，请先用账号密码登录并在设置中绑定。",
  wecom_disabled: "该账号已被禁用，请联系管理员。",
  wecom_state_expired: "扫码会话已过期，请重新扫码。",
  wecom_failed: "企业微信扫码登录失败，请重试。",
  wecom_not_configured: "企业微信登录未启用或配置不完整。",
  wecom_bind_session: "绑定会话已失效，请重新登录后在设置中绑定。",
};

export function LoginForm({
  methods,
  sessionExpired = false,
}: {
  methods: PublicAuthMethods;
  sessionExpired?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [method, setMethod] = useState<LoginMethod>("local");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(
    QUERY_ERRORS[searchParams.get("error") ?? ""] ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [wecomSubmitting, setWecomSubmitting] = useState(() =>
    Boolean(searchParams.get("ticket")),
  );
  const nextPath = searchParams.get("next");
  const redirectTarget =
    nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : "/";

  const showMethodPicker = methods.ldap.enabled || methods.wecom.enabled;
  const externalMethods: LoginMethod[] = [
    ...(methods.ldap.enabled ? (["ldap"] as const) : []),
    ...(methods.wecom.enabled ? (["wecom"] as const) : []),
  ];
  const currentExternalIndex = externalMethods.indexOf(method);
  const cornerMethod: LoginMethod | null =
    externalMethods.length === 0
      ? null
      : method === "local"
        ? externalMethods[0]
        : externalMethods.length > 1
          ? externalMethods[(currentExternalIndex + 1) % externalMethods.length]
          : null;
  const cornerName =
    cornerMethod === "ldap"
      ? methods.ldap.name
      : cornerMethod === "wecom"
        ? methods.wecom.name
        : "";

  const switchMethod = (next: LoginMethod) => {
    setMethod(next);
    setError(null);
    setWecomSubmitting(false);
  };

  const handleWecomLogin = async (payload: WecomLoginPayload) => {
    setError(null);
    setWecomSubmitting(true);
    try {
      if (payload.authMode === "sso") {
        const result = await api.post<{ mode: "login" | "bind" }>(
          "/api/auth/wecom/sso/callback",
          { ticket: payload.ticket },
        );
        router.replace(result.mode === "bind" ? "/settings?wecom=bound" : "/");
      } else {
        await api.post("/api/auth/wecom/callback", {
          code: payload.code,
          state: payload.state,
        });
        router.push("/");
      }
      router.refresh();
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "企业微信扫码登录失败，请重试",
      );
      setWecomSubmitting(false);
    }
  };

  useEffect(() => {
    const ticket = searchParams.get("ticket");
    if (!ticket || window.self !== window.top) return;
    let cancelled = false;
    api
      .post<{ mode: "login" | "bind" }>("/api/auth/wecom/sso/callback", { ticket })
      .then((result) => {
        if (cancelled) return;
        router.replace(result.mode === "bind" ? "/settings?wecom=bound" : "/");
        router.refresh();
      })
      .catch((callbackError) => {
        if (cancelled) return;
        setError(
          callbackError instanceof Error
            ? callbackError.message
            : "统一认证中心登录失败，请重试",
        );
        setWecomSubmitting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router, searchParams]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.post("/api/auth/login", {
        identifier,
        password,
        method: method === "ldap" ? "ldap" : "local",
      });
      router.push(redirectTarget);
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "登录失败，请稍后重试");
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-dvh overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-[52%] overflow-hidden lg:block">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: "url('/login-background.svg')",
            backgroundSize: "auto 100%",
            backgroundPosition: "100% 50%",
            backgroundRepeat: "no-repeat",
          }}
          aria-hidden="true"
        />
      </div>
      <section className="relative z-10 hidden w-1/2 flex-col justify-between p-10 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-white/15">
            <Cloud className="size-5" />
          </div>
          <div>
            <p className="text-base font-semibold">VaultCabin</p>
            <p className="text-xs text-white/70">私有文件舱</p>
          </div>
        </div>

        <div className="max-w-md">
          <h1 className="text-3xl font-semibold leading-tight">
            文件集中管理，
            <br />
            大文件极速传输。
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-white/75">
            私有部署、内容去重、分片秒传与可控分享，为团队提供安全可靠的文件资产底座。
          </p>

          <ul className="mt-8 space-y-4 text-sm">
            <li className="flex items-start gap-3">
              <HardDrive className="mt-0.5 size-4 shrink-0 text-white/80" />
              <span className="text-white/85">分片上传与断点续传，大文件稳定传输</span>
            </li>
            <li className="flex items-start gap-3">
              <Share2 className="mt-0.5 size-4 shrink-0 text-white/80" />
              <span className="text-white/85">提取码、有效期与下载次数可控分享</span>
            </li>
            <li className="flex items-start gap-3">
              <FolderLock className="mt-0.5 size-4 shrink-0 text-white/80" />
              <span className="text-white/85">内容寻址去重，相同文件秒传不占额外空间</span>
            </li>
            <li className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-white/80" />
              <span className="text-white/85">用户配额、操作审计与回收站保护</span>
            </li>
          </ul>
        </div>

        <p className="text-xs text-white/50">VaultCabin · 私有部署文件管理平台</p>
      </section>

      <section className="relative z-10 flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-white">
              <Cloud className="size-5" />
            </div>
            <p className="text-base font-semibold text-foreground">VaultCabin</p>
          </div>

          <div className="relative rounded-2xl border border-border bg-surface p-6 shadow-sm">
            {cornerMethod ? (
              <Tooltip
                content={`使用${cornerName}登录`}
                className="absolute right-0 top-0"
              >
                <button
                  type="button"
                  aria-label={`使用${cornerName}登录`}
                  onClick={() => switchMethod(cornerMethod)}
                  className="flex h-12 w-12 flex-col items-center justify-center gap-0.5 rounded-bl-2xl rounded-tr-2xl bg-primary text-white shadow-sm transition-colors hover:bg-primary-hover"
                >
                  {cornerMethod === "ldap" ? (
                    <>
                      <UserLock className="size-4" />
                      <span className="text-[8px] font-semibold leading-none">LDAP</span>
                    </>
                  ) : (
                    <QrCode className="size-4" />
                  )}
                </button>
              </Tooltip>
            ) : null}

            <h2 className="text-xl font-semibold text-foreground">登录</h2>
            <p className="mt-1 text-sm text-muted">
              {method === "ldap"
                ? `使用 ${methods.ldap.name} 账号登录`
                : method === "wecom"
                  ? "使用企业微信扫码登录"
                  : "使用用户名或邮箱登录"}
            </p>

            {sessionExpired || searchParams.get("reason") === "expired" ? (
              <div
                className="mt-4 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning"
                role="alert"
              >
                登录会话已过期，请重新登录
              </div>
            ) : null}

            {showMethodPicker ? (
              <div className="mt-5 flex flex-wrap gap-1 rounded-lg bg-surface-muted p-1">
                <MethodButton
                  active={method === "local"}
                  icon={<KeyRound className="size-3.5" />}
                  label="本地账号"
                  onClick={() => switchMethod("local")}
                />
                {methods.ldap.enabled ? (
                  <MethodButton
                    active={method === "ldap"}
                    icon={<Building2 className="size-3.5" />}
                    label={methods.ldap.name}
                    onClick={() => switchMethod("ldap")}
                  />
                ) : null}
                {methods.wecom.enabled ? (
                  <MethodButton
                    active={method === "wecom"}
                    icon={<QrCode className="size-3.5" />}
                    label={methods.wecom.name}
                    onClick={() => switchMethod("wecom")}
                  />
                ) : null}
              </div>
            ) : null}

            {method === "wecom" ? (
              <div>
                <WecomQrLogin onSuccess={handleWecomLogin} />
                {wecomSubmitting ? (
                  <p className="mt-3 text-center text-xs text-muted">扫码成功，正在登录…</p>
                ) : null}
                {error ? (
                  <div
                    className="mt-3 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
                    role="alert"
                  >
                    {error}
                  </div>
                ) : null}
              </div>
            ) : (
              <form className="mt-6 space-y-4" noValidate onSubmit={submit}>
                <Input
                  label={method === "ldap" ? "LDAP 账号" : "用户名或邮箱"}
                  requiredMark
                  name="identifier"
                  type="text"
                  autoComplete="username"
                  placeholder={method === "ldap" ? "请输入 LDAP 用户名" : "请输入用户名或邮箱"}
                  value={identifier}
                  onChange={(event) => setIdentifier(event.target.value)}
                  required
                  autoFocus
                />

                <div className="space-y-1.5">
                  <label htmlFor="password" className="block text-sm font-medium text-foreground">
                    密码
                    <span className="ml-0.5 text-danger">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="请输入密码"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                      className="h-10 w-full rounded-lg border border-border bg-surface px-3 pr-10 text-sm text-foreground placeholder:text-muted/70 focus:border-primary focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? "隐藏密码" : "显示密码"}
                      className="absolute right-1 top-1 rounded-md p-1.5 text-muted hover:bg-surface-muted hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>

                {error ? (
                  <div
                    className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
                    role="alert"
                  >
                    {error}
                  </div>
                ) : null}

                <Button type="submit" variant="primary" className="w-full" loading={loading}>
                  登录
                </Button>

                {method === "local" ? (
                  <div className="flex justify-end">
                    <Link
                      href="/forgot-password"
                      className="text-sm text-primary hover:text-primary-hover"
                    >
                      找回密码
                    </Link>
                  </div>
                ) : null}
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function MethodButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={
        active
          ? "flex flex-1 items-center justify-center gap-1.5 rounded-md bg-surface px-3 py-1.5 text-xs font-medium text-primary shadow-sm"
          : "flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-foreground"
      }
    >
      {icon}
      {label}
    </button>
  );
}
