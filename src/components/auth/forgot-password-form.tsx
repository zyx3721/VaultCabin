"use client";

import { CheckCircle2, Mail } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AuthPageShell } from "./auth-page-shell";
import { Button, Input } from "@/components/ui";
import { api } from "@/lib/api";

export function ForgotPasswordForm({ enabled = true }: { enabled?: boolean }) {
  const [identifier, setIdentifier] = useState("");
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.post("/api/auth/forgot-password", { identifier });
      setSubmitted(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "提交失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthPageShell
      title="找回密码"
      description="输入用户名或邮箱，我们会向账号绑定的邮箱发送重置链接。"
    >
      {submitted ? (
        <div className="mt-6 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-success/10 text-success">
            <CheckCircle2 className="size-7" />
          </div>
          <p className="mt-4 text-sm font-medium text-foreground">请求已提交</p>
          <p className="mt-2 text-sm text-muted">
            如果账号存在且邮件服务已配置，重置链接会发送到绑定邮箱。链接有效期有限，请及时查收；若未收到，请联系管理员。
          </p>
          <Link
            href="/login"
            className="mt-5 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
          >
            返回登录
          </Link>
        </div>
      ) : (
        <form className="mt-6 space-y-4" noValidate onSubmit={submit}>
          {!enabled ? (
            <div className="rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
              当前系统尚未启用邮件找回密码，请联系管理员重置密码。
            </div>
          ) : null}

          <Input
            label="用户名或邮箱"
            requiredMark
            name="identifier"
            placeholder="请输入用户名或邮箱"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            autoComplete="username"
            required
            disabled={!enabled}
            autoFocus
          />

          {error ? (
            <div
              className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          <Button
            type="submit"
            variant="primary"
            className="w-full"
            loading={loading}
            disabled={!enabled}
          >
            <Mail className="size-4" />
            发送重置链接
          </Button>

          <div className="text-center">
            <Link href="/login" className="text-sm text-primary hover:text-primary-hover">
              返回登录
            </Link>
          </div>
        </form>
      )}
    </AuthPageShell>
  );
}
