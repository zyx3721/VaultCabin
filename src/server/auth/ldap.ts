import { Client, Filter, type ClientOptions } from "ldapts";
import type { LdapPublicConfig } from "@/server/services/auth-config";

export type LdapFailure =
  | { kind: "invalid-credentials"; message: string }
  | { kind: "connection"; message: string }
  | { kind: "ambiguous"; message: string }
  | { kind: "not-found"; message: string };

export class LdapError extends Error {
  kind: LdapFailure["kind"];

  constructor(kind: LdapFailure["kind"], message: string) {
    super(message);
    this.name = "LdapError";
    this.kind = kind;
  }
}

type LdapOptions = LdapPublicConfig & { bindPassword: string };

function buildUrl(config: LdapPublicConfig): string {
  const protocol = config.useTLS ? "ldaps" : "ldap";
  const host = config.host
    .trim()
    .replace(/^ldaps?:\/\//i, "")
    .replace(/\/+$/, "");
  return `${protocol}://${host}:${config.port}`;
}

function createClient(config: LdapPublicConfig): Client {
  const timeout = Math.max(3, config.timeoutSeconds) * 1000;
  const options: ClientOptions = {
    url: buildUrl(config),
    timeout,
    connectTimeout: timeout,
  };
  // ldapts 在明文 LDAP 连接上传入 tlsOptions 会触发部分 AD 重置连接。
  // 仅在 LDAPS 模式初始化 TLS；STARTTLS 由 startTLS() 单独传入 TLS 参数。
  if (config.useTLS) {
    options.tlsOptions = {
      rejectUnauthorized: !config.insecureSkipVerify,
      servername: config.host.trim().replace(/^ldaps?:\/\//i, "").replace(/\/+$/, ""),
    };
  }
  return new Client(options);
}

async function prepareClient(client: Client, config: LdapPublicConfig): Promise<void> {
  if (config.startTLS && !config.useTLS) {
    await client.startTLS({ rejectUnauthorized: !config.insecureSkipVerify });
  }
}

function isInvalidCredentialError(error: unknown): boolean {
  const code = (error as { code?: number | string })?.code;
  return code === 49 || code === "49";
}

function friendlyError(error: unknown): string {
  if (error instanceof LdapError) return error.message;
  const message = error instanceof Error ? error.message : String(error);
  if (/certificate|self.signed|unable to verify/i.test(message)) {
    return "LDAP 证书校验失败，请检查证书或启用跳过证书校验";
  }
  if (/timeout|timed out/i.test(message)) return "连接 LDAP 超时，请检查地址、端口和网络";
  if (/ECONNRESET|socket hang up|read ECONNRESET/i.test(message)) {
    return "LDAP 服务重置了连接，请检查地址和端口，并尝试启用 STARTTLS 或 LDAPS";
  }
  if (/ECONNREFUSED/i.test(message)) return "无法连接 LDAP 服务，请检查地址和端口";
  return `LDAP 连接失败：${message}`;
}

function normalizeGroupFilter(groupFilter: string, username?: string): string {
  let filter = groupFilter.trim();
  if (!filter) return "";
  if (!filter.startsWith("(")) filter = `(memberOf=${Filter.escape(filter)})`;
  if (username !== undefined) {
    filter = filter.replace(/%\{user\}|\{username\}/g, Filter.escape(username));
  }
  return filter;
}

function buildFilter(template: string, username: string, groupFilter = ""): string {
  let filter = template.trim();
  if (!filter.startsWith("(")) filter = `(${filter}=%{user})`;
  const escaped = Filter.escape(username);
  const primary = filter.replace(/%\{user\}|\{username\}/g, escaped);
  const group = normalizeGroupFilter(groupFilter, username);
  return group ? `(&${primary}${group})` : primary;
}

export async function ldapAuthenticate(
  config: LdapOptions,
  username: string,
  password: string,
): Promise<{ dn: string }> {
  if (!username.trim() || !password) {
    throw new LdapError("invalid-credentials", "请输入 LDAP 用户名和密码");
  }

  const filter = buildFilter(config.userFilter, username, config.groupFilter);
  const client = createClient(config);
  let dn = "";

  try {
    await prepareClient(client, config);
    await client.bind(config.bindDN, config.bindPassword);
    const result = await client.search(config.baseDN, {
      scope: "sub",
      filter,
      sizeLimit: 2,
      timeLimit: 10,
      attributes: ["dn"],
    });

    if (result.searchEntries.length === 0) {
      throw new LdapError("not-found", "LDAP 中未找到该用户");
    }
    if (result.searchEntries.length > 1) {
      throw new LdapError("ambiguous", "LDAP 用户查询结果不唯一，请细化用户过滤器");
    }
    dn = result.searchEntries[0].dn;
  } catch (error) {
    if (error instanceof LdapError) throw error;
    if (isInvalidCredentialError(error)) {
      throw new LdapError("invalid-credentials", "LDAP 服务账号绑定失败，请检查绑定 DN 或密码");
    }
    throw new LdapError("connection", friendlyError(error));
  } finally {
    await client.unbind().catch(() => undefined);
  }

  const userClient = createClient(config);
  try {
    await prepareClient(userClient, config);
    await userClient.bind(dn, password);
  } catch (error) {
    if (isInvalidCredentialError(error)) {
      throw new LdapError("invalid-credentials", "LDAP 用户名或密码不正确");
    }
    throw new LdapError("connection", friendlyError(error));
  } finally {
    await userClient.unbind().catch(() => undefined);
  }

  return { dn };
}

export async function testLdapConnection(config: LdapOptions): Promise<{ matchedUsers: number }> {
  const client = createClient(config);
  try {
    await prepareClient(client, config);
    try {
      await client.bind(config.bindDN, config.bindPassword);
    } catch (error) {
      if (isInvalidCredentialError(error)) {
        throw new LdapError("invalid-credentials", "LDAP 服务账号绑定失败，请检查绑定 DN 或密码");
      }
      throw new LdapError("connection", `LDAP 服务绑定失败：${friendlyError(error)}`);
    }

    const groupFilter = normalizeGroupFilter(config.groupFilter);
    let filter = "";
    if (groupFilter) {
      filter = groupFilter.replace(/%\{user\}|\{username\}/g, "*");
    } else {
      filter = config.userFilter.trim() || "(sAMAccountName=%{user})";
      if (!filter.startsWith("(")) filter = `(${filter}=%{user})`;
      filter = filter.replace(/%\{user\}|\{username\}/g, "*");
    }

    let result;
    try {
      result = await client.search(config.baseDN, {
        scope: "sub",
        filter,
        paged: { pageSize: 500 },
        timeLimit: 15,
        attributes: ["dn"],
      });
    } catch (error) {
      throw new LdapError("connection", `LDAP 搜索失败：${friendlyError(error)}`);
    }
    return { matchedUsers: result.searchEntries.length };
  } finally {
    await client.unbind().catch(() => undefined);
  }
}
