import { createHmac, createHash, randomBytes, timingSafeEqual } from "node:crypto";

const WECOM_API = "https://qyapi.weixin.qq.com";
const STATE_TTL_SECONDS = 5 * 60;
const TOKEN_CACHE_MS = 7000 * 1000;

type WecomTokenResponse = {
  errcode?: number;
  errmsg?: string;
  access_token?: string;
  expires_in?: number;
};

type WecomUserInfoResponse = {
  errcode?: number;
  errmsg?: string;
  userid?: string;
  openid?: string;
};

type WecomStatePayload = {
  purpose: "login" | "bind";
  userId?: string;
  exp: number;
  nonce: string;
};

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

export class WecomError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WecomError";
  }
}

function getStateSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET 未配置，无法签名企业微信 state");
  return secret;
}

export function signWecomState(input: {
  purpose: "login" | "bind";
  userId?: string;
  ttlSeconds?: number;
}): string {
  const payload: WecomStatePayload = {
    purpose: input.purpose,
    userId: input.userId,
    exp: Math.floor(Date.now() / 1000) + (input.ttlSeconds ?? STATE_TTL_SECONDS),
    nonce: randomBytes(12).toString("base64url"),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", getStateSecret()).update(body).digest("base64url");
  return `${body}.${signature}`;
}

export function verifyWecomState(
  state: string,
  expectedPurpose: "login" | "bind",
): WecomStatePayload | null {
  const [body, signature] = state.split(".");
  if (!body || !signature) return null;
  const expected = createHmac("sha256", getStateSecret()).update(body).digest("base64url");
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as WecomStatePayload;
    if (payload.purpose !== expectedPurpose) return null;
    if (!payload.exp || payload.exp * 1000 <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function buildWecomAuthorizeUrl(input: {
  corpid: string;
  agentid: string;
  redirectUri: string;
  state: string;
}): string {
  const params = new URLSearchParams({
    login_type: "CorpApp",
    appid: input.corpid,
    agentid: input.agentid,
    redirect_uri: input.redirectUri,
    state: input.state,
  });
  return `https://login.work.weixin.qq.com/wwlogin/sso/login?${params.toString()}`;
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new WecomError(`企业微信接口返回 HTTP ${response.status}`);
  return (await response.json()) as T;
}

function wecomErrorMessage(errcode: number | undefined, errmsg?: string): string {
  switch (errcode) {
    case 40029:
      return "企业微信授权码无效或已使用，请重新扫码";
    case 60020:
      return "当前服务器 IP 不在企业微信应用的可信 IP 列表内";
    case 40014:
    case 42001:
      return "企业微信 access_token 失效，请重试";
    case 40013:
      return "企业微信企业 ID 不正确";
    default:
      return errmsg ? `企业微信接口错误：${errmsg}` : "企业微信接口调用失败";
  }
}

export async function getWecomAccessToken(corpid: string, secret: string): Promise<string> {
  const cacheKey = createHash("sha256").update(`${corpid}\0${secret}`).digest("hex");
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.token;

  const url = `${WECOM_API}/cgi-bin/gettoken?${new URLSearchParams({
    corpid,
    corpsecret: secret,
  }).toString()}`;
  const data = await fetchJson<WecomTokenResponse>(url);
  if (!data.access_token) {
    throw new WecomError(wecomErrorMessage(data.errcode, data.errmsg));
  }
  tokenCache.set(cacheKey, {
    token: data.access_token,
    expiresAt: Date.now() + Math.min(data.expires_in ?? 7200, TOKEN_CACHE_MS / 1000) * 1000,
  });
  return data.access_token;
}

export async function testWecomCredentials(corpid: string, secret: string): Promise<void> {
  await getWecomAccessToken(corpid, secret);
}

export async function exchangeWecomCode(
  corpid: string,
  secret: string,
  code: string,
): Promise<{ userId: string }> {
  const token = await getWecomAccessToken(corpid, secret);
  const url = `${WECOM_API}/cgi-bin/auth/getuserinfo?${new URLSearchParams({
    access_token: token,
    code,
  }).toString()}`;
  const data = await fetchJson<WecomUserInfoResponse>(url);

  if (data.errcode) {
    if (data.errcode === 40014 || data.errcode === 42001) {
      tokenCache.delete(
        createHash("sha256").update(`${corpid}\0${secret}`).digest("hex"),
      );
    }
    throw new WecomError(wecomErrorMessage(data.errcode, data.errmsg));
  }
  if (!data.userid) {
    throw new WecomError("该企业微信账号不是企业成员，无法登录");
  }
  return { userId: data.userid };
}
