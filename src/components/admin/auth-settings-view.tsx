"use client";

import { Building2, Mail, QrCode, Save, Send } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { Badge, Button, Input, Skeleton, Switch } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { AdminAuthSettings } from "@/lib/types";

type Tab = "ldap" | "wecom" | "smtp";

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "ldap", label: "AD/LDAP", icon: <Building2 className="size-4" /> },
  { id: "wecom", label: "企业微信", icon: <QrCode className="size-4" /> },
  { id: "smtp", label: "邮件与找回密码", icon: <Mail className="size-4" /> },
];

export function AuthSettingsView() {
  const { data, isLoading, mutate } = useSWR<AdminAuthSettings>(
    "/api/admin/auth",
    api.get,
  );
  const [tab, setTab] = useState<Tab>("ldap");

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 lg:p-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">认证配置</h2>
        <p className="mt-0.5 text-sm text-muted">
          配置 AD/LDAP、企业微信扫码和邮件找回密码。未启用的方式不会出现在登录页。
        </p>
      </div>

      <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            aria-pressed={tab === item.id}
            className={cn(
              "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              tab === item.id
                ? "bg-primary-soft text-primary"
                : "text-muted hover:bg-surface-muted hover:text-foreground",
            )}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      {isLoading || !data ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : tab === "ldap" ? (
        <LdapForm
          key={`ldap-${data.ldap.enabled}-${data.ldap.hasBindPassword}`}
          settings={data.ldap}
          onSaved={() => void mutate()}
        />
      ) : tab === "wecom" ? (
        <WecomForm
          key={`wecom-${data.wecom.enabled}-${data.wecom.authMode}-${data.wecom.hasSecret}-${data.wecom.hasSsoAppSecret}`}
          settings={data.wecom}
          onSaved={() => void mutate()}
        />
      ) : (
        <SmtpForm
          key={`smtp-${data.smtp.enabled}-${data.smtp.hasPassword}`}
          settings={data.smtp}
          onSaved={() => void mutate()}
        />
      )}
    </div>
  );
}

function FormHeader({
  icon,
  title,
  description,
  enabled,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  enabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4 lg:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-10 items-center justify-center rounded-lg bg-primary-soft text-primary">
            {icon}
          </span>
          <div>
            <h3 className="text-sm font-semibold text-foreground">{title}</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p>
          </div>
        </div>
        <Badge tone={enabled ? "success" : "neutral"}>{enabled ? "已启用" : "未启用"}</Badge>
      </div>
      <div className="mt-5 space-y-4">{children}</div>
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div
      onClick={() => onChange(!checked)}
      className="flex cursor-pointer select-none items-center justify-between gap-4 rounded-lg border border-border px-3 py-2.5 transition-colors hover:bg-surface-muted/40"
    >
      <div>
        <p className="text-sm font-medium text-foreground">{label}</p>
        {description ? <p className="mt-0.5 text-xs text-muted">{description}</p> : null}
      </div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

function FormActions({
  saving,
  testing,
  onSave,
  onTest,
  testLabel = "测试连接",
  disabled,
}: {
  saving: boolean;
  testing: boolean;
  onSave: () => void;
  onTest: () => void;
  testLabel?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button variant="secondary" onClick={onTest} loading={testing} disabled={disabled}>
        <Send className="size-4" />
        {testLabel}
      </Button>
      <Button variant="primary" onClick={onSave} loading={saving}>
        <Save className="size-4" />
        保存配置
      </Button>
    </div>
  );
}

function LdapForm({
  settings,
  onSaved,
}: {
  settings: AdminAuthSettings["ldap"];
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState(settings);
  const [bindPassword, setBindPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const patch = (values: Partial<AdminAuthSettings["ldap"]>) =>
    setForm((current) => ({ ...current, ...values }));

  const save = async () => {
    if (form.enabled) {
      const validationError = !form.host.trim()
        ? "服务器地址不能为空"
        : !form.port
          ? "端口不能为空"
          : form.port < 1 || form.port > 65535
            ? "端口需为 1-65535"
            : !form.baseDN.trim()
              ? "Base DN 不能为空"
              : !form.bindDN.trim()
                ? "绑定 DN 不能为空"
                : !bindPassword && !form.hasBindPassword
                  ? "绑定密码不能为空"
                  : !form.userFilter.trim()
                    ? "用户过滤器不能为空"
                    : null;
      if (validationError) {
        toast.error(validationError);
        return;
      }
    }
    setSaving(true);
    try {
      await api.put("/api/admin/auth/ldap", {
        ...form,
        bindPassword: bindPassword || undefined,
      });
      toast.success("AD/LDAP 配置已保存");
      setBindPassword("");
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setTesting(true);
    try {
      const result = await api.post<{ matchedUsers: number }>("/api/admin/auth/test", {
        provider: "ldap",
      });
      toast.success(`连接成功，匹配到 ${result.matchedUsers} 个用户`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "测试失败");
    } finally {
      setTesting(false);
    }
  };

  return (
    <FormHeader
      icon={<Building2 className="size-5" />}
      title="AD/LDAP 认证"
      description="服务账号用于搜索用户，随后使用用户 DN 与输入密码二次 Bind。平台不会自动创建账号。"
      enabled={form.enabled}
    >
      <ToggleRow
        label="启用 AD/LDAP 登录"
        description="启用后登录页会显示 AD/LDAP 登录方式"
        checked={form.enabled}
        onChange={(enabled) => patch({ enabled })}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="服务器地址"
          requiredMark
          value={form.host}
          onChange={(event) => patch({ host: event.target.value })}
          placeholder="ldap.company.local"
        />
        <Input
          label="端口"
          requiredMark
          type="number"
          min={1}
          max={65535}
          value={form.port}
          onChange={(event) => patch({ port: Number(event.target.value) })}
        />
        <Input
          label="Base DN"
          requiredMark
          value={form.baseDN}
          onChange={(event) => patch({ baseDN: event.target.value })}
          placeholder="DC=company,DC=local"
        />
        <Input
          label="绑定 DN"
          requiredMark
          value={form.bindDN}
          onChange={(event) => patch({ bindDN: event.target.value })}
          placeholder="CN=svc,OU=Service,DC=company,DC=local"
        />
        <Input
          label="绑定密码"
          requiredMark
          type="password"
          value={bindPassword}
          onChange={(event) => setBindPassword(event.target.value)}
          placeholder={form.hasBindPassword ? "已配置，留空则不修改" : "请输入服务账号密码"}
          autoComplete="new-password"
        />
        <Input
          label="用户过滤器"
          requiredMark
          value={form.userFilter}
          onChange={(event) => patch({ userFilter: event.target.value })}
          placeholder="(sAMAccountName=%{user})"
          hint="使用 %{user} 或 {username} 作为用户名占位符"
        />
        <Input
          label="超时（秒）"
          type="number"
          min={3}
          max={60}
          value={form.timeoutSeconds}
          onChange={(event) => patch({ timeoutSeconds: Number(event.target.value) })}
        />
        <Input
          label="用户组过滤器"
          value={form.groupFilter}
          onChange={(event) => patch({ groupFilter: event.target.value })}
          placeholder="CN=VaultCabin,OU=Groups,DC=company,DC=local"
          hint="可填组 DN，或完整过滤器；留空不限制"
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <ToggleRow
          label="LDAPS"
          description="直接使用 TLS 连接"
          checked={form.useTLS}
          onChange={(useTLS) => patch({ useTLS, startTLS: useTLS ? false : form.startTLS })}
        />
        <ToggleRow
          label="STARTTLS"
          description="在普通连接上升级 TLS"
          checked={form.startTLS}
          onChange={(startTLS) => patch({ startTLS, useTLS: startTLS ? false : form.useTLS })}
        />
        <ToggleRow
          label="跳过证书校验"
          description="仅用于自签名证书"
          checked={form.insecureSkipVerify}
          onChange={(insecureSkipVerify) => patch({ insecureSkipVerify })}
        />
      </div>

      <FormActions
        saving={saving}
        testing={testing}
        onSave={save}
        onTest={test}
        disabled={!form.enabled}
        testLabel="测试连接"
      />
      <p className="text-right text-xs text-muted">测试使用已保存的配置，请先保存再测试。</p>
    </FormHeader>
  );
}

function WecomForm({
  settings,
  onSaved,
}: {
  settings: AdminAuthSettings["wecom"];
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState(settings);
  const [secret, setSecret] = useState("");
  const [ssoSecret, setSsoSecret] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const patch = (values: Partial<AdminAuthSettings["wecom"]>) =>
    setForm((current) => ({ ...current, ...values }));
  const sso = form.authMode === "sso";

  const save = async () => {
    if (form.enabled) {
      const validationError = sso
        ? !form.ssoBaseUrl.trim()
          ? "认证中心地址不能为空"
          : !/^https?:\/\//i.test(form.ssoBaseUrl.trim())
            ? "认证中心地址需以 http:// 或 https:// 开头"
            : !form.ssoAppID.trim()
              ? "应用标识不能为空"
              : !ssoSecret && !form.hasSsoAppSecret
                ? "应用密钥不能为空"
                : null
        : !form.corpid.trim()
          ? "企业 ID 不能为空"
          : !form.agentid.trim()
            ? "应用 AgentId 不能为空"
            : !secret && !form.hasSecret
              ? "应用 Secret 不能为空"
              : null;
      if (validationError) {
        toast.error(validationError);
        return;
      }
    }
    setSaving(true);
    try {
      await api.put("/api/admin/auth/wecom", {
        ...form,
        secret: secret || undefined,
        ssoAppSecret: ssoSecret || undefined,
      });
      toast.success("企业微信配置已保存");
      setSecret("");
      setSsoSecret("");
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    setTesting(true);
    try {
      await api.post("/api/admin/auth/test", { provider: "wecom" });
      toast.success(sso ? "统一认证中心可访问" : "企业微信凭据验证成功");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "测试失败");
    } finally {
      setTesting(false);
    }
  };

  return (
    <FormHeader
      icon={<QrCode className="size-5" />}
      title="企业微信认证"
      description="支持直连企业微信，或经由 wecom-auth-center 统一认证中心扫码。用户需先绑定企业微信。"
      enabled={form.enabled}
    >
      <ToggleRow
        label="启用企业微信登录"
        description="启用后登录页会显示企业微信登录方式"
        checked={form.enabled}
        onChange={(enabled) => patch({ enabled })}
      />

      <div className="space-y-3">
        <p className="text-xs font-semibold text-foreground">认证方式</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <AuthModeCard
            active={!sso}
            title="直连企业微信"
            description="本系统直接持有企微应用凭据并完成扫码"
            onClick={() => patch({ authMode: "direct" })}
          />
          <AuthModeCard
            active={sso}
            title="统一认证中心"
            description="经由 wecom-auth-center 完成企微扫码后回跳"
            onClick={() => patch({ authMode: "sso" })}
          />
        </div>

        <p className="pt-1 text-xs font-semibold text-foreground">应用配置</p>
        {sso ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="认证中心地址"
              requiredMark
              value={form.ssoBaseUrl}
              onChange={(event) => patch({ ssoBaseUrl: event.target.value })}
              placeholder="https://oauth.example.com"
              hint="统一认证中心的外部访问地址"
            />
            <Input
              label="应用标识"
              requiredMark
              value={form.ssoAppID}
              onChange={(event) => patch({ ssoAppID: event.target.value })}
              placeholder="vaultcabin"
              hint="认证中心 apps 配置中的条目名"
            />
            <Input
              label="应用密钥"
              requiredMark
              type="password"
              value={ssoSecret}
              onChange={(event) => setSsoSecret(event.target.value)}
              placeholder={
                form.hasSsoAppSecret ? "已配置，留空则不修改" : "与认证中心 app_secret 一致"
              }
              autoComplete="new-password"
            />
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="企业 ID（corpid）"
              requiredMark
              value={form.corpid}
              onChange={(event) => patch({ corpid: event.target.value })}
              placeholder="wwxxxxxxxxxxxxxxxx"
            />
            <Input
              label="应用 AgentId"
              requiredMark
              value={form.agentid}
              onChange={(event) => patch({ agentid: event.target.value })}
              placeholder="1000002"
            />
            <Input
              label="应用 Secret"
              requiredMark
              type="password"
              value={secret}
              onChange={(event) => setSecret(event.target.value)}
              placeholder={form.hasSecret ? "已配置，留空则不修改" : "请输入自建应用 Secret"}
              autoComplete="new-password"
            />
            <Input
              label="回调地址（可选）"
              value={form.redirectUri}
              onChange={(event) => patch({ redirectUri: event.target.value })}
              placeholder="https://pan.company.com/api/auth/wecom/callback"
              hint="留空则使用当前访问域名；需与企业微信可信域名一致"
            />
          </div>
        )}
      </div>

      <div className="rounded-lg border border-border bg-surface-muted/40 px-3 py-2 text-xs leading-relaxed text-muted">
        {sso
          ? "配置步骤：部署企业微信统一认证中心（wecom-auth-center）→ 在认证中心 config.yaml 的 apps 下为本系统新增条目：domain 填本系统外部访问地址、callback_path 填 /sso/callback、app_secret 填 32 位以上随机密钥 →在上方填写认证中心地址、应用标识与应用密钥（与认证中心保持一致）→ 重启认证中心使配置生效。登录时本系统跳转认证中心完成企微扫码，认证中心携带一次性 ticket 回跳本系统 /sso/callback 完成登录或绑定。"
          : "配置步骤：企业微信管理后台 →「应用管理」→ 自建应用（记录 AgentID 与 Secret）→在「网页授权及 JS-SDK」中把回调域名加入可信域名 → 在「企业可信 IP」中加入本服务出口 IP。扫码确认后由企微官方登录面板回调授权码，本系统自动完成登录或绑定。"}
      </div>

      <FormActions
        saving={saving}
        testing={testing}
        onSave={save}
        onTest={test}
        disabled={!form.enabled}
        testLabel={sso ? "测试认证中心" : "验证凭据"}
      />
      <p className="text-right text-xs text-muted">测试使用已保存的配置，请先保存再测试。</p>
    </FormHeader>
  );
}

function AuthModeCard({
  active,
  title,
  description,
  onClick,
}: {
  active: boolean;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-xl border p-3 text-left transition-all duration-300 ease-out hover:-translate-y-0.5",
        active
          ? "border-primary bg-primary-soft shadow-sm"
          : "border-border bg-surface hover:border-primary/40 hover:bg-surface-muted/50",
      )}
    >
      <span className="flex items-center gap-2 text-sm font-medium text-foreground">
        <span
          className={cn(
            "size-2 rounded-full",
            active ? "bg-primary" : "bg-border-strong",
          )}
        />
        {title}
      </span>
      <span className="mt-1 block text-xs leading-relaxed text-muted">{description}</span>
    </button>
  );
}

function SmtpForm({
  settings,
  onSaved,
}: {
  settings: AdminAuthSettings["smtp"];
  onSaved: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState(settings);
  const [password, setPassword] = useState("");
  const [testTo, setTestTo] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const patch = (values: Partial<AdminAuthSettings["smtp"]>) =>
    setForm((current) => ({ ...current, ...values }));

  const save = async () => {
    if (form.enabled) {
      const validationError = !form.host.trim()
        ? "SMTP 主机不能为空"
        : !form.port
          ? "端口不能为空"
          : form.port < 1 || form.port > 65535
            ? "端口需为 1-65535"
            : !form.fromEmail.trim()
              ? "发件邮箱不能为空"
              : form.user.trim() && !password && !form.hasPassword
                ? "SMTP 密码不能为空"
                : null;
      if (validationError) {
        toast.error(validationError);
        return;
      }
    }
    setSaving(true);
    try {
      await api.put("/api/admin/auth/smtp", {
        ...form,
        password: password || undefined,
      });
      toast.success("邮件配置已保存");
      setPassword("");
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const test = async () => {
    if (!testTo.trim()) {
      toast.error("请输入测试收件邮箱");
      return;
    }
    setTesting(true);
    try {
      await api.post("/api/admin/auth/test", { provider: "smtp", to: testTo.trim() });
      toast.success("测试邮件已发送");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "发送失败");
    } finally {
      setTesting(false);
    }
  };

  return (
    <FormHeader
      icon={<Mail className="size-5" />}
      title="邮件与找回密码"
      description="SMTP 用于发送密码重置邮件。启用找回密码后，登录页才会显示「找回密码」入口。"
      enabled={form.enabled}
    >
      <ToggleRow
        label="启用邮件与找回密码"
        description="启用后可通过 SMTP 发送密码重置邮件，并显示找回密码入口"
        checked={form.enabled}
        onChange={(enabled) => patch({ enabled })}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          label="SMTP 主机"
          requiredMark
          value={form.host}
          onChange={(event) => patch({ host: event.target.value })}
          placeholder="smtp.company.com"
        />
        <Input
          label="端口"
          requiredMark
          type="number"
          min={1}
          max={65535}
          value={form.port}
          onChange={(event) => patch({ port: Number(event.target.value) })}
        />
        <Input
          label="SMTP 用户名"
          value={form.user}
          onChange={(event) => patch({ user: event.target.value })}
          placeholder="留空表示无认证"
          autoComplete="username"
        />
        <Input
          label="SMTP 密码 / 授权码"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={form.hasPassword ? "已配置，留空则不修改" : "请输入 SMTP 密码"}
          autoComplete="new-password"
        />
        <Input
          label="发件邮箱"
          requiredMark
          type="text"
          inputMode="email"
          value={form.fromEmail}
          onChange={(event) => patch({ fromEmail: event.target.value })}
          placeholder="noreply@company.com"
        />
        <Input
          label="发件人名称"
          value={form.fromName}
          onChange={(event) => patch({ fromName: event.target.value })}
          placeholder="VaultCabin"
        />
        <Input
          label="站点访问地址（可选）"
          value={form.publicBaseUrl}
          onChange={(event) => patch({ publicBaseUrl: event.target.value })}
          placeholder="https://pan.company.com"
          hint="用于拼接重置链接；留空使用当前请求域名"
        />
        <Input
          label="重置链接有效期（分钟）"
          type="number"
          min={10}
          max={120}
          value={form.resetTtlMinutes}
          onChange={(event) => patch({ resetTtlMinutes: Number(event.target.value) })}
        />
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <ToggleRow
          label="隐式 TLS"
          description="通常用于 465 端口"
          checked={form.secure}
          onChange={(secure) => patch({ secure, startTLS: secure ? false : form.startTLS })}
        />
        <ToggleRow
          label="STARTTLS"
          description="普通端口升级 TLS"
          checked={form.startTLS}
          onChange={(startTLS) => patch({ startTLS, secure: startTLS ? false : form.secure })}
        />
        <ToggleRow
          label="跳过证书校验"
          description="仅用于自签名证书"
          checked={form.insecureSkipVerify}
          onChange={(insecureSkipVerify) => patch({ insecureSkipVerify })}
        />
      </div>

      <Input
        label="测试收件邮箱"
        type="text"
        inputMode="email"
        value={testTo}
        onChange={(event) => setTestTo(event.target.value)}
        placeholder="your@company.com"
        hint="保存配置后，可用下方「发送测试邮件」验证 SMTP 是否可用"
      />

      <FormActions
        saving={saving}
        testing={testing}
        onSave={save}
        onTest={test}
        disabled={!form.enabled}
        testLabel="发送测试邮件"
      />
      <p className="text-right text-xs text-muted">测试使用已保存的配置，请先保存再测试。</p>
    </FormHeader>
  );
}
