import nodemailer from "nodemailer";
import { getSmtpProvider, isSmtpReady } from "@/server/services/auth-config";

type MailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

const EMAIL_PATTERN = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createTransport(provider: NonNullable<Awaited<ReturnType<typeof getSmtpProvider>>>) {
  const { config, secrets } = provider;
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    requireTLS: config.startTLS,
    ignoreTLS: config.allowInsecureAuth && !config.secure && !config.startTLS,
    auth: config.user
      ? { user: config.user, pass: secrets.password ?? "" }
      : undefined,
    tls: { rejectUnauthorized: !config.insecureSkipVerify },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

export async function sendMail(message: MailMessage): Promise<void> {
  if (!EMAIL_PATTERN.test(message.to)) throw new Error("收件邮箱格式不正确");

  const provider = await getSmtpProvider();
  if (!provider || !isSmtpReady(provider)) {
    throw new Error("SMTP 邮件服务未配置或未启用");
  }

  const transport = createTransport(provider);
  await transport.sendMail({
    from: {
      name: provider.config.fromName || "VaultCabin",
      address: provider.config.fromEmail,
    },
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });
}

export async function sendTestEmail(to: string): Promise<void> {
  await sendMail({
    to,
    subject: "VaultCabin SMTP 测试邮件",
    text: "这是一封来自 VaultCabin 的 SMTP 测试邮件。收到后说明邮件配置可用。",
    html: `
      <div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a">
        <h2 style="margin:0 0 12px">VaultCabin SMTP 测试</h2>
        <p style="margin:0 0 8px">这是一封测试邮件，收到后说明邮件配置可用。</p>
        <p style="margin:0;color:#64748b;font-size:13px">如非本人操作，请忽略本邮件。</p>
      </div>
    `,
  });
}

export async function sendPasswordResetEmail(input: {
  to: string;
  name: string;
  link: string;
  expiresMinutes: number;
  ip?: string | null;
}): Promise<void> {
  const name = escapeHtml(input.name);
  const link = escapeHtml(input.link);
  const ip = input.ip ? escapeHtml(input.ip) : "未知";

  await sendMail({
    to: input.to,
    subject: "VaultCabin 密码重置",
    text: [
      `${input.name}，您好：`,
      `我们收到了重置 VaultCabin 密码的请求，请在 ${input.expiresMinutes} 分钟内打开以下链接完成重置：`,
      input.link,
      `请求来源 IP：${ip}`,
      "如非本人操作，请忽略本邮件，您的密码不会被修改。",
    ].join("\n\n"),
    html: `
      <div style="font-family:system-ui,-apple-system,'Segoe UI',sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a">
        <h2 style="margin:0 0 16px">重置 VaultCabin 密码</h2>
        <p style="margin:0 0 12px">${name}，您好：</p>
        <p style="margin:0 0 16px">我们收到了重置密码的请求，请在 <strong>${input.expiresMinutes} 分钟</strong>内点击下方按钮完成重置。</p>
        <p style="margin:0 0 20px">
          <a href="${link}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#2563eb;color:#fff;text-decoration:none">重置密码</a>
        </p>
        <p style="margin:0 0 8px;color:#64748b;font-size:13px">若按钮无法点击，请复制以下链接到浏览器打开：</p>
        <p style="margin:0 0 16px;word-break:break-all;color:#2563eb;font-size:13px">${link}</p>
        <p style="margin:0;color:#64748b;font-size:13px">请求来源 IP：${ip}<br/>如非本人操作，请忽略本邮件，您的密码不会被修改。</p>
      </div>
    `,
  });
}
