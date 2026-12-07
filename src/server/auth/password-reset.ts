import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/server/db/client";
import { sendPasswordResetEmail } from "@/server/auth/mail";
import { Errors } from "@/server/http/errors";
import { getSmtpProvider, isSmtpReady } from "@/server/services/auth-config";

const TOKEN_BYTES = 32;
const COOLDOWN_MS = 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function findUserByIdentifier(identifier: string) {
  const normalized = identifier.trim().toLowerCase();
  if (!normalized) return null;
  return normalized.includes("@")
    ? prisma.user.findUnique({ where: { email: normalized } })
    : prisma.user.findUnique({ where: { username: normalized } });
}

/**
 * 请求重置密码。无论账号是否存在都返回 sent=true，避免账号枚举。
 * 找不到账号、未启用邮件或发送失败时静默返回。
 */
export async function requestPasswordReset(input: {
  identifier: string;
  origin: string;
  ip?: string | null;
}): Promise<{ sent: boolean; userId?: string }> {
  const provider = await getSmtpProvider();
  if (!provider || !isSmtpReady(provider)) {
    return { sent: false };
  }

  const user = await findUserByIdentifier(input.identifier);
  if (!user || user.status !== "active" || !user.passwordHash) {
    return { sent: false };
  }

  const recent = await prisma.passwordResetToken.findFirst({
    where: { userId: user.id, createdAt: { gte: new Date(Date.now() - COOLDOWN_MS) } },
    orderBy: { createdAt: "desc" },
  });
  if (recent) return { sent: true, userId: user.id };

  const token = randomBytes(TOKEN_BYTES).toString("base64url");
  const expiresAt = new Date(Date.now() + provider.config.resetTtlMinutes * 60 * 1000);

  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { userId: user.id } }),
    prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt },
    }),
  ]);

  const base = provider.config.publicBaseUrl || input.origin.replace(/\/+$/, "");
  const link = `${base}/reset-password?token=${encodeURIComponent(token)}`;

  try {
    await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      link,
      expiresMinutes: provider.config.resetTtlMinutes,
      ip: input.ip,
    });
  } catch (error) {
    console.error("[password-reset] 邮件发送失败", error);
    await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });
    return { sent: false, userId: user.id };
  }

  return { sent: true, userId: user.id };
}

export async function resetPasswordWithToken(input: {
  token: string;
  password: string;
}): Promise<{ userId: string }> {
  const tokenHash = hashToken(input.token);
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (
    !record ||
    record.usedAt ||
    record.expiresAt.getTime() <= Date.now() ||
    record.user.status !== "active"
  ) {
    throw Errors.invalid("重置链接无效或已过期，请重新申请");
  }

  const passwordHash = await bcrypt.hash(input.password, 10);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: record.userId },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    }),
    prisma.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    }),
    prisma.passwordResetToken.deleteMany({
      where: { userId: record.userId, id: { not: record.id } },
    }),
  ]);

  return { userId: record.userId };
}
