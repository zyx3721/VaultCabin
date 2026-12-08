"use client";

import { CheckCircle2, KeyRound } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AuthPageShell } from "./auth-page-shell";
import { Button, Input } from "@/components/ui";
import { api } from "@/lib/api";

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("密码至少 8 位");
      return;
    }
    if (password !== confirmPassword) {
      setError("两次输入的密码不一致");
      return;
    }
    setLoading(true);
    try {
      await api.post("/api/auth/reset-password", { token, password });
      setDone(true);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "重置失败，请稍后重试");
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <AuthPageShell title="重置密码" description="重置链接不完整。">
        <p className="mt-4 text-sm text-danger">缺少重置令牌，请重新申请找回密码。</p>
        <Link
          href="/forgot-password"
          className="mt-5 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
        >
          重新申请
        </Link>
      </AuthPageShell>
    );
  }

  return (
    <AuthPageShell title="设置新密码" description="请设置至少 8 位的新密码，完成后所有旧会话将失效。">
      {done ? (
        <div className="mt-6 text-center">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-success/10 text-success">
            <CheckCircle2 className="size-7" />
          </div>
          <p className="mt-4 text-sm font-medium text-foreground">密码已重置</p>
          <p className="mt-2 text-sm text-muted">请使用新密码重新登录。</p>
          <Link
            href="/login"
            className="mt-5 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
          >
            前往登录
          </Link>
        </div>
      ) : (
        <form className="mt-6 space-y-4" noValidate onSubmit={submit}>
          <Input
            label="新密码"
            requiredMark
            name="password"
            type="password"
            placeholder="至少 8 位"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            required
            autoFocus
          />
          <Input
            label="确认新密码"
            requiredMark
            name="confirmPassword"
            type="password"
            placeholder="再次输入新密码"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            autoComplete="new-password"
            required
          />

          {error ? (
            <div
              className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          <Button type="submit" variant="primary" className="w-full" loading={loading}>
            <KeyRound className="size-4" />
            重置密码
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
