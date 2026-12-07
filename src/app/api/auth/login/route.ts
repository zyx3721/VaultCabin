import { z } from "zod";
import { prisma } from "@/server/db/client";
import { audit } from "@/server/audit";
import { ldapAuthenticate, LdapError } from "@/server/auth/ldap";
import { verifyPassword } from "@/server/auth/password";
import { setSessionCookie } from "@/server/auth/session";
import { getLdapProvider, isLdapReady } from "@/server/services/auth-config";
import { AppError } from "@/server/http/errors";
import { apiRoute, ok } from "@/server/http/response";

const schema = z
  .object({
    identifier: z.string().trim().min(1, "请输入用户名或邮箱").optional(),
    email: z.string().trim().min(1).optional(),
    password: z.string().min(1, "请输入密码"),
    method: z.enum(["local", "ldap"]).default("local"),
  })
  .transform((input) => ({
    identifier: (input.identifier ?? input.email ?? "").trim().toLowerCase(),
    password: input.password,
    method: input.method,
  }));

async function findUser(identifier: string) {
  return identifier.includes("@")
    ? prisma.user.findUnique({ where: { email: identifier } })
    : prisma.user.findUnique({ where: { username: identifier } });
}

export const POST = apiRoute(async (request: Request) => {
  const input = schema.parse(await request.json());

  if (input.method === "ldap") {
    const provider = await getLdapProvider();
    if (!isLdapReady(provider)) {
      throw new AppError("LDAP_NOT_CONFIGURED", "AD/LDAP 登录未启用或配置不完整", 400);
    }

    try {
      await ldapAuthenticate(
        { ...provider.config, bindPassword: provider.secrets.bindPassword ?? "" },
        input.identifier,
        input.password,
      );
    } catch (error) {
      await audit({
        action: "auth.login.failed",
        resourceType: "session",
        metadata: { identifier: input.identifier, method: "ldap" },
      });
      if (error instanceof LdapError) {
        if (error.kind === "invalid-credentials" || error.kind === "not-found") {
          throw new AppError("INVALID_CREDENTIALS", "LDAP 用户名或密码不正确", 401);
        }
        throw new AppError("LDAP_UNAVAILABLE", error.message, 502);
      }
      throw new AppError("LDAP_UNAVAILABLE", "LDAP 认证服务不可用", 502);
    }

    const user = await findUser(input.identifier);
    if (!user) {
      await audit({
        action: "auth.login.failed",
        resourceType: "session",
        metadata: { identifier: input.identifier, method: "ldap", reason: "not-provisioned" },
      });
      throw new AppError("USER_NOT_PROVISIONED", "该 LDAP 账号尚未在平台开通", 401);
    }
    if (user.status !== "active") {
      throw new AppError("ACCOUNT_DISABLED", "账号已被禁用，请联系管理员", 403);
    }

    await setSessionCookie(user.id, user.tokenVersion);
    await audit({
      userId: user.id,
      action: "auth.login.ldap",
      resourceType: "session",
      resourceId: user.id,
      metadata: { identifier: input.identifier },
    });

    return ok({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });
  }

  const user = await findUser(input.identifier);

  if (!user || !user.passwordHash) {
    await audit({
      userId: user?.id ?? null,
      action: "auth.login.failed",
      resourceType: "session",
      metadata: { identifier: input.identifier },
    });
    throw new AppError(
      "INVALID_CREDENTIALS",
      user && !user.passwordHash
        ? "该账号未设置本地密码，请使用对应认证方式登录"
        : "用户名或密码不正确",
      401,
    );
  }

  if (!(await verifyPassword(input.password, user.passwordHash))) {
    await audit({
      userId: user.id,
      action: "auth.login.failed",
      resourceType: "session",
      metadata: { identifier: input.identifier },
    });
    throw new AppError("INVALID_CREDENTIALS", "用户名或密码不正确", 401);
  }

  if (user.status !== "active") {
    throw new AppError("ACCOUNT_DISABLED", "账号已被禁用，请联系管理员", 403);
  }

  await setSessionCookie(user.id, user.tokenVersion);

  await audit({
    userId: user.id,
    action: "auth.login",
    resourceType: "session",
    resourceId: user.id,
    metadata: { identifier: input.identifier },
  });

  return ok({
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      name: user.name,
      role: user.role,
    },
  });
});