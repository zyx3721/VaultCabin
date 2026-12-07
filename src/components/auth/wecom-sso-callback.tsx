"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

/**
 * 统一认证中心回跳落地页。
 * 在登录页的 iframe 内时只渲染占位内容，由父窗口读取 ticket 完成登录；
 * 直接打开时由本页完成 ticket 校验并跳转。
 */
export function WecomSsoCallback() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState<string | null>(() =>
    searchParams.get("ticket") ? null : "缺少统一认证中心登录凭证，请重新发起登录。",
  );

  useEffect(() => {
    if (window.self !== window.top) return;
    const ticket = searchParams.get("ticket");
    if (!ticket) return;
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
          callbackError instanceof Error ? callbackError.message : "统一认证中心登录失败，请重试",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [router, searchParams]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
        <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
          {error ? (
            <span className="text-lg font-semibold">!</span>
          ) : (
            <Loader2 className="size-5 animate-spin" />
          )}
        </div>
        <h1 className="mt-4 text-lg font-semibold text-foreground">
          {error ? "登录失败" : "正在完成统一认证"}
        </h1>
        <p className="mt-2 text-sm text-muted">
          {error ?? "正在校验统一认证中心返回的登录凭证，请稍候…"}
        </p>
        {error ? (
          <Link
            href="/login"
            className="mt-5 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-white hover:bg-primary-hover"
          >
            返回登录
          </Link>
        ) : null}
      </div>
    </main>
  );
}
