import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { SESSION_COOKIE_MAX_AGE_SECONDS, SESSION_TTL_SECONDS } from "@/server/config/session-ttl";
import { prisma } from "@/server/db/client";
import { Errors } from "@/server/http/errors";

export const SESSION_COOKIE = "vaultcabin_session";
export const SHARE_TTL_SECONDS = 60 * 60 * 24; // 分享访问令牌 1 天

export type SessionUser = {
  id: string;
  username: string | null;
  email: string;
  name: string;
  role: string;
  quotaBytes: number;
  usedBytes: number;
  status: string;
};

function getSecret(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("AUTH_SECRET 未配置，无法签发会话");
  }
  return new TextEncoder().encode(secret);
}

export async function signSession(userId: string, tokenVersion = 0): Promise<string> {
  return new SignJWT({ scope: "session", v: tokenVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(getSecret());
}

export async function verifySessionToken(
  token: string,
): Promise<{ userId: string; version: number } | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    if (payload.scope !== "session" || typeof payload.sub !== "string") return null;
    if (typeof payload.iat !== "number") return null;
    // 旧 token 的 exp 可能仍为 24 小时，按 iat 统一执行当前空闲超时策略。
    if (Math.floor(Date.now() / 1000) - payload.iat > SESSION_TTL_SECONDS) return null;
    return {
      userId: payload.sub,
      version: typeof payload.v === "number" ? payload.v : 0,
    };
  } catch {
    return null;
  }
}

async function findSessionUser(userId: string, version: number) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.status !== "active" || user.tokenVersion !== version) return null;
  return user;
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await verifySessionToken(token);
  if (!session) return null;

  const user = await findSessionUser(session.userId, session.version);
  if (!user) return null;

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    name: user.name,
    role: user.role,
    quotaBytes: user.quotaBytes,
    usedBytes: user.usedBytes,
    status: user.status,
  };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw Errors.unauthenticated();
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") throw Errors.forbidden("需要管理员权限");
  return user;
}

export async function setSessionCookie(
  userId: string,
  tokenVersion = 0,
): Promise<void> {
  const store = await cookies();
  // 不设置 Secure 标志，HTTP 与 HTTPS 部署均可登录；生产环境仍应通过 HTTPS 访问。
  store.set(SESSION_COOKIE, await signSession(userId, tokenVersion), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
  });
}

export async function renewSessionCookie(): Promise<boolean> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return false;

  const session = await verifySessionToken(token);
  if (!session) return false;

  const user = await findSessionUser(session.userId, session.version);
  if (!user) return false;

  await setSessionCookie(user.id, user.tokenVersion);
  return true;
}

export async function hasSessionCookie(): Promise<boolean> {
  const store = await cookies();
  return Boolean(store.get(SESSION_COOKIE)?.value);
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export async function signShareAccess(shareId: string): Promise<string> {
  return new SignJWT({ scope: "share" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(shareId)
    .setIssuedAt()
    .setExpirationTime(`${SHARE_TTL_SECONDS}s`)
    .sign(getSecret());
}

export async function verifyShareAccess(token: string, shareId: string): Promise<boolean> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return payload.scope === "share" && payload.sub === shareId;
  } catch {
    return false;
  }
}