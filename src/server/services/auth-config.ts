import type { Prisma } from "@/generated/prisma";
import { prisma } from "@/server/db/client";
import { decryptSecret, encryptSecret } from "@/server/auth/secrets";
import { Errors } from "@/server/http/errors";

export type LdapPublicConfig = {
  name: string;
  host: string;
  port: number;
  baseDN: string;
  bindDN: string;
  userFilter: string;
  groupFilter: string;
  useTLS: boolean;
  startTLS: boolean;
  insecureSkipVerify: boolean;
  timeoutSeconds: number;
};

export type LdapSecrets = { bindPassword: string };

export type WecomAuthMode = "direct" | "sso";

export type WecomPublicConfig = {
  name: string;
  authMode: WecomAuthMode;
  corpid: string;
  agentid: string;
  redirectUri: string;
  ssoBaseUrl: string;
  ssoAppID: string;
};

export type WecomSecrets = { secret: string; ssoAppSecret: string };

export type SmtpPublicConfig = {
  name: string;
  host: string;
  port: number;
  secure: boolean;
  startTLS: boolean;
  allowInsecureAuth: boolean;
  insecureSkipVerify: boolean;
  user: string;
  fromEmail: string;
  fromName: string;
  publicBaseUrl: string;
  resetTtlMinutes: number;
};

export type SmtpSecrets = { password: string };

type ProviderRow = {
  enabled: boolean;
  config: Prisma.JsonValue;
  secrets: string | null;
};

const LDAP_DEFAULT: LdapPublicConfig = {
  name: "AD/LDAP",
  host: "",
  port: 389,
  baseDN: "",
  bindDN: "",
  userFilter: "(sAMAccountName=%{user})",
  groupFilter: "",
  useTLS: false,
  startTLS: false,
  insecureSkipVerify: false,
  timeoutSeconds: 8,
};

const WECOM_DEFAULT: WecomPublicConfig = {
  name: "企业微信",
  authMode: "direct",
  corpid: "",
  agentid: "",
  redirectUri: "",
  ssoBaseUrl: "",
  ssoAppID: "",
};

const SMTP_DEFAULT: SmtpPublicConfig = {
  name: "邮件通知",
  host: "",
  port: 465,
  secure: true,
  startTLS: false,
  allowInsecureAuth: false,
  insecureSkipVerify: false,
  user: "",
  fromEmail: "",
  fromName: "VaultCabin",
  publicBaseUrl: "",
  resetTtlMinutes: 30,
};

async function getRow(provider: string): Promise<ProviderRow | null> {
  return prisma.authProviderConfig.findUnique({
    where: { provider },
    select: { enabled: true, config: true, secrets: true },
  });
}

function readConfig<T>(row: ProviderRow | null, fallback: T): T {
  if (!row || typeof row.config !== "object" || row.config === null || Array.isArray(row.config)) {
    return fallback;
  }
  return { ...fallback, ...(row.config as Partial<T>) };
}

function readSecrets<T>(row: ProviderRow | null): Partial<T> {
  if (!row?.secrets) return {};
  try {
    return JSON.parse(decryptSecret(row.secrets)) as Partial<T>;
  } catch (error) {
    console.error("[auth-config] 无法解密认证配置", error);
    return {};
  }
}

export async function getLdapProvider(): Promise<{
  enabled: boolean;
  config: LdapPublicConfig;
  secrets: Partial<LdapSecrets>;
} | null> {
  const row = await getRow("ldap");
  if (!row) return null;
  return {
    enabled: row.enabled,
    config: readConfig(row, LDAP_DEFAULT),
    secrets: readSecrets<LdapSecrets>(row),
  };
}

export async function getWecomProvider(): Promise<{
  enabled: boolean;
  config: WecomPublicConfig;
  secrets: Partial<WecomSecrets>;
} | null> {
  const row = await getRow("wecom");
  if (!row) return null;
  return {
    enabled: row.enabled,
    config: readConfig(row, WECOM_DEFAULT),
    secrets: readSecrets<WecomSecrets>(row),
  };
}

export async function getSmtpProvider(): Promise<{
  enabled: boolean;
  config: SmtpPublicConfig;
  secrets: Partial<SmtpSecrets>;
} | null> {
  const row = await getRow("smtp");
  if (!row) return null;
  return {
    enabled: row.enabled,
    config: readConfig(row, SMTP_DEFAULT),
    secrets: readSecrets<SmtpSecrets>(row),
  };
}

export function isLdapReady(
  provider: Awaited<ReturnType<typeof getLdapProvider>>,
): provider is NonNullable<Awaited<ReturnType<typeof getLdapProvider>>> {
  if (!provider?.enabled) return false;
  const { config, secrets } = provider;
  return Boolean(
    config.host &&
      config.port &&
      config.baseDN &&
      config.bindDN &&
      config.userFilter &&
      secrets.bindPassword,
  );
}

export function isWecomReady(
  provider: Awaited<ReturnType<typeof getWecomProvider>>,
): provider is NonNullable<Awaited<ReturnType<typeof getWecomProvider>>> {
  if (!provider?.enabled) return false;
  const { config, secrets } = provider;
  if (config.authMode === "sso") {
    return Boolean(config.ssoBaseUrl && config.ssoAppID && secrets.ssoAppSecret);
  }
  return Boolean(config.corpid && config.agentid && secrets.secret);
}

export function isSmtpReady(
  provider: Awaited<ReturnType<typeof getSmtpProvider>>,
): provider is NonNullable<Awaited<ReturnType<typeof getSmtpProvider>>> {
  if (!provider?.enabled) return false;
  const { config } = provider;
  return Boolean(config.host && config.port && config.fromEmail);
}

export async function getPublicAuthMethods() {
  const [ldap, wecom, smtp] = await Promise.all([
    getLdapProvider(),
    getWecomProvider(),
    getSmtpProvider(),
  ]);

  return {
    local: { enabled: true, name: "本地账号" },
    ldap: {
      enabled: isLdapReady(ldap),
      name: ldap?.config.name || "AD/LDAP",
    },
    wecom: {
      enabled: isWecomReady(wecom),
      name: wecom?.config.name || "企业微信",
      mode: wecom?.config.authMode ?? "direct",
    },
    passwordReset: {
      enabled: Boolean(smtp?.enabled && isSmtpReady(smtp)),
    },
  };
}

export async function getAdminAuthSettings() {
  const [ldap, wecom, smtp] = await Promise.all([
    getLdapProvider(),
    getWecomProvider(),
    getSmtpProvider(),
  ]);

  return {
    ldap: {
      ...LDAP_DEFAULT,
      ...(ldap?.config ?? {}),
      enabled: Boolean(ldap?.enabled),
      hasBindPassword: Boolean(ldap?.secrets.bindPassword),
    },
    wecom: {
      ...WECOM_DEFAULT,
      ...(wecom?.config ?? {}),
      enabled: Boolean(wecom?.enabled),
      hasSecret: Boolean(wecom?.secrets.secret),
      hasSsoAppSecret: Boolean(wecom?.secrets.ssoAppSecret),
    },
    smtp: {
      ...SMTP_DEFAULT,
      ...(smtp?.config ?? {}),
      enabled: Boolean(smtp?.enabled),
      hasPassword: Boolean(smtp?.secrets.password),
    },
  };
}

type SaveOptions = {
  enabled: boolean;
  config: Record<string, unknown>;
  secretPatch: Record<string, string | undefined>;
};

async function saveProvider(provider: string, options: SaveOptions) {
  const existing = await getRow(provider);
  const existingSecrets = readSecrets<Record<string, string>>(existing);
  const mergedSecrets = { ...existingSecrets };
  for (const [key, value] of Object.entries(options.secretPatch)) {
    if (value) mergedSecrets[key] = value;
  }
  const hasSecrets = Object.values(mergedSecrets).some(Boolean);

  await prisma.authProviderConfig.upsert({
    where: { provider },
    update: {
      enabled: options.enabled,
      config: options.config as Prisma.InputJsonValue,
      secrets: hasSecrets ? encryptSecret(JSON.stringify(mergedSecrets)) : null,
    },
    create: {
      provider,
      enabled: options.enabled,
      config: options.config as Prisma.InputJsonValue,
      secrets: hasSecrets ? encryptSecret(JSON.stringify(mergedSecrets)) : null,
    },
  });
}

export async function saveLdapSettings(input: LdapPublicConfig & {
  enabled: boolean;
  bindPassword?: string;
}) {
  const config: LdapPublicConfig = {
    name: input.name.trim() || LDAP_DEFAULT.name,
    host: input.host.trim(),
    port: Number(input.port) || 389,
    baseDN: input.baseDN.trim(),
    bindDN: input.bindDN.trim(),
    userFilter: input.userFilter.trim(),
    groupFilter: input.groupFilter.trim(),
    useTLS: input.useTLS,
    startTLS: input.startTLS,
    insecureSkipVerify: input.insecureSkipVerify,
    timeoutSeconds: Math.max(3, Math.min(60, Number(input.timeoutSeconds) || 8)),
  };

  if (config.useTLS && config.startTLS) {
    throw Errors.invalid("LDAPS 与 STARTTLS 不能同时启用");
  }
  if (input.enabled) {
    if (!config.host) throw Errors.invalid("服务器地址不能为空");
    if (!config.port) throw Errors.invalid("端口不能为空");
    if (!config.baseDN) throw Errors.invalid("Base DN 不能为空");
    if (!config.bindDN) throw Errors.invalid("绑定 DN 不能为空");
    const existing = await getLdapProvider();
    if (!input.bindPassword && !existing?.secrets.bindPassword) {
      throw Errors.invalid("绑定密码不能为空");
    }
    if (!config.userFilter) throw Errors.invalid("用户过滤器不能为空");
  }

  await saveProvider("ldap", {
    enabled: input.enabled,
    config: config as unknown as Record<string, unknown>,
    secretPatch: { bindPassword: input.bindPassword },
  });
}

export async function saveWecomSettings(input: WecomPublicConfig & {
  enabled: boolean;
  secret?: string;
  ssoAppSecret?: string;
}) {
  const config: WecomPublicConfig = {
    name: input.name.trim() || WECOM_DEFAULT.name,
    authMode: input.authMode === "sso" ? "sso" : "direct",
    corpid: input.corpid.trim(),
    agentid: input.agentid.trim(),
    redirectUri: input.redirectUri.trim(),
    ssoBaseUrl: input.ssoBaseUrl.trim().replace(/\/+$/, ""),
    ssoAppID: input.ssoAppID.trim(),
  };

  if (input.enabled) {
    const existing = await getWecomProvider();
    if (config.authMode === "sso") {
      if (!config.ssoBaseUrl) throw Errors.invalid("认证中心地址不能为空");
      if (!/^https?:\/\//i.test(config.ssoBaseUrl)) {
        throw Errors.invalid("认证中心地址需以 http:// 或 https:// 开头");
      }
      if (!config.ssoAppID) throw Errors.invalid("应用标识不能为空");
      if (!input.ssoAppSecret && !existing?.secrets.ssoAppSecret) {
        throw Errors.invalid("应用密钥不能为空");
      }
    } else {
      if (!config.corpid) throw Errors.invalid("企业 ID 不能为空");
      if (!config.agentid) throw Errors.invalid("应用 AgentId 不能为空");
      if (!input.secret && !existing?.secrets.secret) {
        throw Errors.invalid("应用 Secret 不能为空");
      }
    }
  }

  await saveProvider("wecom", {
    enabled: input.enabled,
    config: config as unknown as Record<string, unknown>,
    secretPatch: {
      secret: input.secret,
      ssoAppSecret: input.ssoAppSecret,
    },
  });
}

export async function saveSmtpSettings(input: SmtpPublicConfig & {
  enabled: boolean;
  password?: string;
}) {
  const config: SmtpPublicConfig = {
    name: input.name.trim() || SMTP_DEFAULT.name,
    host: input.host.trim(),
    port: Number(input.port) || 465,
    secure: input.secure,
    startTLS: input.startTLS,
    allowInsecureAuth: input.allowInsecureAuth,
    insecureSkipVerify: input.insecureSkipVerify,
    user: input.user.trim(),
    fromEmail: input.fromEmail.trim(),
    fromName: input.fromName.trim() || SMTP_DEFAULT.fromName,
    publicBaseUrl: input.publicBaseUrl.trim().replace(/\/+$/, ""),
    resetTtlMinutes: Math.max(10, Math.min(120, Number(input.resetTtlMinutes) || 30)),
  };

  if (config.secure && config.startTLS) {
    throw Errors.invalid("SMTP 隐式 TLS 与 STARTTLS 不能同时启用");
  }
  if (input.enabled && !isSmtpConfigValid(config)) {
    if (!config.host) throw Errors.invalid("SMTP 主机不能为空");
    if (!config.port) throw Errors.invalid("端口不能为空");
    if (!config.fromEmail) throw Errors.invalid("发件邮箱不能为空");
    throw Errors.invalid("邮件配置不完整");
  }
  if (config.user && !input.password) {
    const existing = await getSmtpProvider();
    if (!existing?.secrets.password) {
      throw Errors.invalid("SMTP 密码不能为空");
    }
  }

  await saveProvider("smtp", {
    enabled: input.enabled,
    config: config as unknown as Record<string, unknown>,
    secretPatch: { password: input.password },
  });
}

function isSmtpConfigValid(config: SmtpPublicConfig): boolean {
  return Boolean(config.host && config.port && config.fromEmail);
}

export { isSmtpConfigValid };
