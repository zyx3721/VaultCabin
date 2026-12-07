import { z } from "zod";
import { audit } from "@/server/audit";
import { requireAdmin } from "@/server/auth/session";
import {
  saveLdapSettings,
  saveSmtpSettings,
  saveWecomSettings,
} from "@/server/services/auth-config";
import { Errors } from "@/server/http/errors";
import { apiRoute, ok } from "@/server/http/response";

const ldapSchema = z.object({
  enabled: z.boolean(),
  name: z.string().trim().max(40).default("AD/LDAP"),
  host: z.string().trim().max(255).default(""),
  port: z.number().int().min(1).max(65535).default(389),
  baseDN: z.string().trim().max(512).default(""),
  bindDN: z.string().trim().max(512).default(""),
  userFilter: z.string().trim().max(512).default("(sAMAccountName=%{user})"),
  groupFilter: z.string().trim().max(512).default(""),
  useTLS: z.boolean().default(false),
  startTLS: z.boolean().default(false),
  insecureSkipVerify: z.boolean().default(false),
  timeoutSeconds: z.number().int().min(3).max(60).default(8),
  bindPassword: z.string().max(512).optional(),
});

const wecomSchema = z.object({
  enabled: z.boolean(),
  name: z.string().trim().max(40).default("企业微信"),
  authMode: z.enum(["direct", "sso"]).default("direct"),
  corpid: z.string().trim().max(128).default(""),
  agentid: z.string().trim().max(128).default(""),
  redirectUri: z.string().trim().max(512).default(""),
  ssoBaseUrl: z.string().trim().max(512).default(""),
  ssoAppID: z.string().trim().max(128).default(""),
  secret: z.string().max(512).optional(),
  ssoAppSecret: z.string().max(512).optional(),
});

const smtpSchema = z.object({
  enabled: z.boolean(),
  name: z.string().trim().max(40).default("邮件通知"),
  host: z.string().trim().max(255).default(""),
  port: z.number().int().min(1).max(65535).default(465),
  secure: z.boolean().default(true),
  startTLS: z.boolean().default(false),
  allowInsecureAuth: z.boolean().default(false),
  insecureSkipVerify: z.boolean().default(false),
  user: z.string().trim().max(255).default(""),
  fromEmail: z.string().trim().max(255).default(""),
  fromName: z.string().trim().max(64).default("VaultCabin"),
  publicBaseUrl: z.string().trim().max(512).default(""),
  resetTtlMinutes: z.number().int().min(10).max(120).default(30),
  password: z.string().max(512).optional(),
});

export const PUT = apiRoute(
  async (request: Request, context: { params: Promise<{ provider: string }> }) => {
    const admin = await requireAdmin();
    const { provider } = await context.params;
    const body = await request.json();

    if (provider === "ldap") {
      const input = ldapSchema.parse(body);
      await saveLdapSettings(input);
    } else if (provider === "wecom") {
      const input = wecomSchema.parse(body);
      await saveWecomSettings(input);
    } else if (provider === "smtp") {
      const input = smtpSchema.parse(body);
      await saveSmtpSettings(input);
    } else {
      throw Errors.notFound("未知的认证方式");
    }

    await audit({
      userId: admin.id,
      action: "auth.provider.update",
      resourceType: "auth-provider",
      resourceId: provider,
      metadata: { enabled: Boolean(body.enabled) },
    });

    return ok({ success: true });
  },
);
