import { z } from "zod";
import { audit } from "@/server/audit";
import { testLdapConnection, LdapError } from "@/server/auth/ldap";
import { sendTestEmail } from "@/server/auth/mail";
import { requireAdmin } from "@/server/auth/session";
import { testWecomCredentials, WecomError } from "@/server/auth/wecom";
import { testWecomSsoEndpoint, WecomSsoError } from "@/server/auth/wecom-sso";
import {
  getLdapProvider,
  getSmtpProvider,
  getWecomProvider,
  isLdapReady,
  isSmtpReady,
  isWecomReady,
} from "@/server/services/auth-config";
import { AppError } from "@/server/http/errors";
import { apiRoute, ok } from "@/server/http/response";

const schema = z.object({
  provider: z.enum(["ldap", "wecom", "smtp"]),
  to: z.string().trim().email().optional(),
});

export const POST = apiRoute(async (request: Request) => {
  const admin = await requireAdmin();
  const input = schema.parse(await request.json());

  try {
    if (input.provider === "ldap") {
      const provider = await getLdapProvider();
      if (!isLdapReady(provider)) throw new AppError("LDAP_NOT_CONFIGURED", "请先保存并启用 AD/LDAP 配置", 400);
      const result = await testLdapConnection({
        ...provider.config,
        bindPassword: provider.secrets.bindPassword ?? "",
      });
      await audit({
        userId: admin.id,
        action: "auth.provider.test",
        resourceType: "auth-provider",
        resourceId: "ldap",
        metadata: { matchedUsers: result.matchedUsers },
      });
      return ok(result);
    }

    if (input.provider === "wecom") {
      const provider = await getWecomProvider();
      if (!isWecomReady(provider)) throw new AppError("WECOM_NOT_CONFIGURED", "请先保存并启用企业微信配置", 400);
      if (provider.config.authMode === "sso") {
        await testWecomSsoEndpoint({
          baseUrl: provider.config.ssoBaseUrl,
          appId: provider.config.ssoAppID,
        });
      } else {
        await testWecomCredentials(provider.config.corpid, provider.secrets.secret ?? "");
      }
      await audit({
        userId: admin.id,
        action: "auth.provider.test",
        resourceType: "auth-provider",
        resourceId: "wecom",
      });
      return ok({ success: true });
    }

    const provider = await getSmtpProvider();
    if (!isSmtpReady(provider)) throw new AppError("SMTP_NOT_CONFIGURED", "请先保存并启用邮件配置", 400);
    if (!input.to) throw new AppError("INVALID_INPUT", "请输入测试收件邮箱", 422);
    await sendTestEmail(input.to);
    await audit({
      userId: admin.id,
      action: "auth.provider.test",
      resourceType: "auth-provider",
      resourceId: "smtp",
      metadata: { to: input.to },
    });
    return ok({ success: true });
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (error instanceof LdapError || error instanceof WecomError || error instanceof WecomSsoError) {
      throw new AppError("PROVIDER_TEST_FAILED", error.message, 400);
    }
    throw new AppError(
      "PROVIDER_TEST_FAILED",
      error instanceof Error ? error.message : "认证配置测试失败",
      502,
    );
  }
});
