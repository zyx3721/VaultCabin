import { createHmac, timingSafeEqual } from "node:crypto";

export class WecomSsoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WecomSsoError";
  }
}

export function buildWecomSsoLoginUrl(baseUrl: string, appId: string): string {
  return `${baseUrl.replace(/\/+$/, "")}/login?app=${encodeURIComponent(appId)}`;
}

function errorMessage(code: string): string {
  switch (code) {
    case "invalid_app":
      return "统一认证中心未注册本系统的应用标识，请检查应用标识配置";
    case "invalid_sign":
      return "统一认证中心签名校验失败，请检查应用密钥配置";
    case "expired_ts":
      return "与统一认证中心服务器时间偏差过大，请校准系统时钟后重试";
    case "invalid_ticket":
      return "登录凭证无效或已过期，请重新发起登录";
    default:
      return "统一认证中心登录校验失败";
  }
}

export async function verifyWecomSsoTicket(input: {
  baseUrl: string;
  appId: string;
  appSecret: string;
  ticket: string;
}): Promise<{ userId: string; name: string | null }> {
  const ticket = input.ticket.trim();
  if (!ticket) throw new WecomSsoError("登录凭证缺失，请重新发起登录");

  const timestamp = Math.floor(Date.now() / 1000);
  const mac = createHmac("sha256", input.appSecret);
  mac.update(`${input.appId}\n${ticket}\n${timestamp}`);
  const sign = mac.digest("hex");

  let response: Response;
  try {
    response = await fetch(`${input.baseUrl.replace(/\/+$/, "")}/api/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        app: input.appId,
        ticket,
        ts: timestamp,
        sign,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    throw new WecomSsoError("连接统一认证中心失败");
  }

  const raw = await response.text();
  let payload: { userid?: string; name?: string; error?: string } = {};
  try {
    payload = raw ? (JSON.parse(raw) as typeof payload) : {};
  } catch {
    throw new WecomSsoError("解析统一认证中心响应失败");
  }

  if (!response.ok) {
    throw new WecomSsoError(errorMessage(payload.error ?? ""));
  }
  if (!payload.userid) {
    throw new WecomSsoError("统一认证中心未返回成员身份，请确认账号为组织成员");
  }
  return { userId: payload.userid, name: payload.name?.trim() || null };
}

export async function testWecomSsoEndpoint(input: {
  baseUrl: string;
  appId: string;
}): Promise<void> {
  let response: Response;
  try {
    response = await fetch(buildWecomSsoLoginUrl(input.baseUrl, input.appId), {
      signal: AbortSignal.timeout(10_000),
      redirect: "manual",
      cache: "no-store",
    });
  } catch {
    throw new WecomSsoError("连接统一认证中心失败");
  }
  if (response.status >= 400) {
    throw new WecomSsoError(`统一认证中心返回 HTTP ${response.status}`);
  }
}

export function safeEqualHex(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}
