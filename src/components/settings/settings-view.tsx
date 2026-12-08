"use client";

import {
  CheckCircle2,
  HardDrive,
  Link2,
  Mail,
  Monitor,
  Moon,
  QrCode,
  Star,
  Sun,
  UserRound,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Input, PasswordInput, Skeleton } from "@/components/ui";
import { SelectMenu } from "@/components/ui/select-menu";
import { useTheme, type Theme } from "@/components/theme/theme-provider";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatBytes, quotaPercent } from "@/lib/format";
import { SPACE_ROLE_LABEL } from "@/lib/spaces";
import type { PublicAuthMethods, SessionUser, SpacesResponse } from "@/lib/types";

const THEME_OPTIONS: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "浅色", icon: Sun },
  { value: "dark", label: "深色", icon: Moon },
  { value: "system", label: "跟随系统", icon: Monitor },
];

type MeResponse = {
  user: SessionUser;
  stats: { folderCount: number; fileCount: number; logicalBytes: number };
};

type IdentityResponse = {
  identities: { provider: string; bound: boolean; boundAt: string }[];
  wecomBound: boolean;
  ldapBound: boolean;
};

export function SettingsView() {
  const toast = useToast();
  const searchParams = useSearchParams();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const { data, isLoading, mutate } = useSWR<MeResponse>("/api/auth/me", api.get);
  const { data: methods } = useSWR<PublicAuthMethods>("/api/auth/methods", api.get);
  const { data: identities, mutate: mutateIdentities } = useSWR<IdentityResponse>(
    "/api/auth/identities",
    api.get,
  );
  const {
    data: spacesData,
    isLoading: spacesLoading,
    mutate: mutateSpaces,
  } = useSWR<SpacesResponse>("/api/spaces", api.get);

  const [nameOverride, setNameOverride] = useState<string | null>(null);
  const [nameSaving, setNameSaving] = useState(false);
  const [emailOverride, setEmailOverride] = useState<string | null>(null);
  const [emailPassword, setEmailPassword] = useState("");
  const [emailErrors, setEmailErrors] = useState<{
    email?: string;
    currentPassword?: string;
    form?: string;
  }>({});
  const [emailSaving, setEmailSaving] = useState(false);
  const [confirmUnbind, setConfirmUnbind] = useState(false);
  const [unbinding, setUnbinding] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
    form?: string;
  }>({});
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [defaultSpaceSaving, setDefaultSpaceSaving] = useState(false);

  const name = nameOverride ?? data?.user.name ?? "";
  const email = emailOverride ?? data?.user.email ?? "";
  const wecomStatus = searchParams.get("wecom");

  if (isLoading || !data) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 p-4 lg:p-6">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const { user, stats } = data;
  const percent = quotaPercent(user.usedBytes, user.quotaBytes);

  const saveName = async () => {
    setNameSaving(true);
    try {
      await api.patch("/api/auth/me", { name: name.trim() });
      toast.success("资料已更新");
      await mutate();
      setNameOverride(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "更新失败");
    } finally {
      setNameSaving(false);
    }
  };

  const saveDefaultSpace = async (value: string) => {
    const next = value || null;
    if (next === (spacesData?.defaultSpaceId ?? null)) return;

    setDefaultSpaceSaving(true);
    try {
      await api.patch("/api/spaces/default", { spaceId: next });
      await mutateSpaces();
      toast.success(next ? "已设为默认空间" : "已恢复为个人空间");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "设置默认空间失败");
    } finally {
      setDefaultSpaceSaving(false);
    }
  };

  const saveEmail = async () => {
    setEmailErrors({});
    const nextEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      setEmailErrors({ email: "请输入有效的邮箱地址" });
      return;
    }
    if (!emailPassword) {
      setEmailErrors({ currentPassword: "请输入当前密码" });
      return;
    }

    setEmailSaving(true);
    try {
      await api.patch("/api/auth/me", {
        email: nextEmail,
        currentPassword: emailPassword,
      });
      toast.success("邮箱已更新");
      setEmailPassword("");
      setEmailOverride(null);
      await mutate();
    } catch (error) {
      const message = error instanceof Error ? error.message : "邮箱更新失败";
      if (message.includes("当前密码")) {
        setEmailErrors({ currentPassword: message });
      } else if (message.includes("邮箱")) {
        setEmailErrors({ email: message });
      } else {
        setEmailErrors({ form: message });
      }
    } finally {
      setEmailSaving(false);
    }
  };

  const savePassword = async () => {
    setPasswordErrors({});
    if (newPassword.length < 8) {
      setPasswordErrors({ newPassword: "新密码至少 8 位" });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordErrors({ confirmPassword: "两次输入的新密码不一致" });
      return;
    }

    setPasswordSaving(true);
    try {
      await api.patch("/api/auth/me", { currentPassword, newPassword });
      toast.success("密码已更新");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      await mutate();
    } catch (error) {
      const message = error instanceof Error ? error.message : "修改失败";
      if (message.includes("当前密码")) {
        setPasswordErrors({ currentPassword: message });
      } else if (message.includes("新密码")) {
        setPasswordErrors({ newPassword: message });
      } else {
        setPasswordErrors({ form: message });
      }
    } finally {
      setPasswordSaving(false);
    }
  };

  const unbindWecom = async () => {
    setUnbinding(true);
    try {
      await api.delete("/api/auth/wecom/bind");
      toast.success("企业微信已解绑");
      setConfirmUnbind(false);
      await mutateIdentities();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "解绑失败");
    } finally {
      setUnbinding(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 lg:p-6">
      <section className="rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center gap-2">
          <Sun className="size-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">外观</h2>
          {resolvedTheme === "dark" ? (
            <Badge tone="primary">当前深色</Badge>
          ) : (
            <Badge tone="neutral">当前浅色</Badge>
          )}
        </div>
        <p className="mt-1 text-xs text-muted">选择浅色、深色或跟随系统，设置保存在当前浏览器。</p>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {THEME_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = theme === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setTheme(option.value)}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-xl border px-3 py-3 text-sm font-medium transition-colors",
                  active
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border bg-surface text-foreground hover:bg-surface-muted",
                )}
              >
                <Icon className="size-5" />
                {option.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center gap-2">
          <UserRound className="size-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">账号信息</h2>
        </div>

        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted">用户名</dt>
            <dd className="mt-1 truncate text-foreground">{user.username ?? "-"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">登录邮箱</dt>
            <dd className="mt-1 truncate text-foreground">{user.email}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">角色</dt>
            <dd className="mt-1">
              <Badge tone={user.role === "admin" ? "primary" : "neutral"}>
                {user.role === "admin" ? "管理员" : "普通用户"}
              </Badge>
            </dd>
          </div>
        </dl>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Input
              label="显示名称"
              requiredMark
              value={name}
              onChange={(event) => setNameOverride(event.target.value)}
              maxLength={64}
            />
          </div>
          <Button
            variant="primary"
            loading={nameSaving}
            onClick={saveName}
            disabled={!name.trim() || name.trim() === user.name}
          >
            保存名称
          </Button>
        </div>
      </section>

      <section className="rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center gap-2">
          <Mail className="size-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">修改邮箱</h2>
        </div>
        <p className="mt-1 text-xs text-muted">
          邮箱可用于登录和找回密码，修改前需要验证当前密码。
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Input
            label="新邮箱"
            requiredMark
            type="text"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(event) => {
              setEmailOverride(event.target.value);
              setEmailErrors((current) => ({ ...current, email: undefined, form: undefined }));
            }}
            error={emailErrors.email}
          />
          <PasswordInput
            label="当前密码"
            requiredMark
            autoComplete="current-password"
            value={emailPassword}
            onChange={(event) => {
              setEmailPassword(event.target.value);
              setEmailErrors((current) => ({
                ...current,
                currentPassword: undefined,
                form: undefined,
              }));
            }}
            error={emailErrors.currentPassword}
          />
        </div>

        {emailErrors.form ? (
          <p
            className="mt-3 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
            role="alert"
          >
            {emailErrors.form}
          </p>
        ) : null}

        <div className="mt-4 flex justify-end">
          <Button
            variant="primary"
            loading={emailSaving}
            onClick={saveEmail}
            disabled={!email.trim() || email.trim() === user.email || !emailPassword}
          >
            保存邮箱
          </Button>
        </div>
      </section>

      {methods?.wecom.enabled ? (
        <section className="rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center gap-2">
            <QrCode className="size-4 text-primary" />
            <h2 className="text-sm font-semibold text-foreground">企业微信绑定</h2>
            {identities?.wecomBound ? (
              <Badge tone="success">已绑定</Badge>
            ) : (
              <Badge tone="neutral">未绑定</Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-muted">绑定后可以使用企业微信扫码登录本账号。</p>

          {wecomStatus === "bound" ? (
            <div className="mt-3 rounded-lg border border-success/30 bg-success-soft px-3 py-2 text-sm text-success">
              企业微信绑定成功。
            </div>
          ) : wecomStatus === "bound_other" ? (
            <div className="mt-3 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
              该企业微信账号已绑定其他平台账号，请联系管理员处理。
            </div>
          ) : wecomStatus === "not_configured" ? (
            <div className="mt-3 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
              企业微信认证尚未配置或未启用。
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {identities?.wecomBound ? (
              confirmUnbind ? (
                <>
                  <span className="text-xs text-danger">确认解除绑定？解除后将无法扫码登录</span>
                  <Button
                    variant="danger"
                    size="sm"
                    loading={unbinding}
                    onClick={() => void unbindWecom()}
                  >
                    确认解绑
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={unbinding}
                    onClick={() => setConfirmUnbind(false)}
                  >
                    取消
                  </Button>
                </>
              ) : (
                <Button variant="secondary" size="sm" onClick={() => setConfirmUnbind(true)}>
                  解除绑定
                </Button>
              )
            ) : (
              <a
                href="/api/auth/wecom/bind/start"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-white shadow-sm transition-colors hover:bg-primary-hover"
              >
                <Link2 className="size-4" />
                绑定企业微信
              </a>
            )}
          </div>
        </section>
      ) : null}

      <section className="rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center gap-2">
          <Star className="size-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">默认空间</h2>
          {spacesData?.defaultSpaceId ? (
            <Badge tone="primary">已启用</Badge>
          ) : (
            <Badge tone="neutral">个人空间</Badge>
          )}
        </div>
        <p className="mt-1 text-xs text-muted">
          进入「我的文件」时优先打开所选空间；选择「个人空间」表示不启用默认空间。
          团队空间被删除或你不再是成员时，会自动回到个人空间。
        </p>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <SelectMenu
            ariaLabel="默认空间"
            value={spacesData?.defaultSpaceId ?? ""}
            onChange={(value) => void saveDefaultSpace(value)}
            disabled={spacesLoading || defaultSpaceSaving || !spacesData}
            className="h-9 w-full sm:w-72"
            options={[
              { value: "", label: "个人空间" },
              ...(spacesData?.spaces ?? []).map((space) => ({
                value: space.id,
                label: `${space.name}（${SPACE_ROLE_LABEL[space.role]}）`,
              })),
            ]}
          />
          {defaultSpaceSaving ? <span className="text-xs text-muted">保存中…</span> : null}
        </div>
      </section>

      <section className="rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center gap-2">
          <HardDrive className="size-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">存储空间</h2>
        </div>

        <div className="mt-4">
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-foreground">
              {formatBytes(user.usedBytes)} / {formatBytes(user.quotaBytes)}
            </span>
            <span className={percent >= 90 ? "text-danger" : "text-muted"}>{percent}%</span>
          </div>
          <div
            className="mt-2 h-2 overflow-hidden rounded-full bg-surface-muted"
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="存储空间使用率"
          >
            <div
              className={
                percent >= 90
                  ? "h-full rounded-full bg-danger"
                  : percent >= 75
                    ? "h-full rounded-full bg-warning"
                    : "h-full rounded-full bg-primary"
              }
              style={{ width: `${Math.max(2, percent)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-muted">
            统计包含个人与团队空间上传的文件；回收站文件仍占用配额，永久删除后释放。
            秒传文件按逻辑大小计入，同一文件多次上传会重复统计。
          </p>
        </div>

        <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-border pt-4 text-center">
          <div>
            <dt className="text-xs text-muted">文件</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">
              {stats.fileCount}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">文件夹</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">
              {stats.folderCount}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">逻辑大小</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">
              {formatBytes(stats.logicalBytes)}
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-xl border border-border bg-surface p-5">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="size-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">修改密码</h2>
        </div>

        <div className="mt-4 grid gap-3">
          <PasswordInput
            label="当前密码"
            requiredMark
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => {
              setCurrentPassword(event.target.value);
              setPasswordErrors((current) => ({
                ...current,
                currentPassword: undefined,
                form: undefined,
              }));
            }}
            error={passwordErrors.currentPassword}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <PasswordInput
              label="新密码"
              requiredMark
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => {
                setNewPassword(event.target.value);
                setPasswordErrors((current) => ({
                  ...current,
                  newPassword: undefined,
                  form: undefined,
                }));
              }}
              hint="至少 8 位"
              error={passwordErrors.newPassword}
            />
            <PasswordInput
              label="确认新密码"
              requiredMark
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                setPasswordErrors((current) => ({
                  ...current,
                  confirmPassword: undefined,
                  form: undefined,
                }));
              }}
              error={passwordErrors.confirmPassword}
            />
          </div>
        </div>

        {passwordErrors.form ? (
          <p
            className="mt-3 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
            role="alert"
          >
            {passwordErrors.form}
          </p>
        ) : null}

        <div className="mt-4 flex justify-end">
          <Button
            variant="primary"
            loading={passwordSaving}
            onClick={savePassword}
            disabled={!currentPassword || !newPassword || !confirmPassword}
          >
            更新密码
          </Button>
        </div>
      </section>
    </div>
  );
}
