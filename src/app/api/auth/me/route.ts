import { z } from "zod";
import { prisma } from "@/server/db/client";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { requireUser, setSessionCookie } from "@/server/auth/session";
import { Errors } from "@/server/http/errors";
import { apiRoute, ok } from "@/server/http/response";
import { getUserStats } from "@/server/services/files";
import { audit } from "@/server/audit";

export const GET = apiRoute(async () => {
  const user = await requireUser();
  const stats = await getUserStats(user.id);
  return ok({ user, stats });
});

const updateSchema = z
  .object({
    name: z.string().trim().min(1, "名称不能为空").max(64, "名称过长").optional(),
    email: z.string().trim().toLowerCase().email("请输入有效的邮箱").optional(),
    currentPassword: z.string().optional(),
    newPassword: z
      .string()
      .min(8, "新密码至少 8 位")
      .max(128, "新密码过长")
      .optional(),
  })
  .refine((value) => !value.newPassword || Boolean(value.currentPassword), {
    message: "修改密码需要提供当前密码",
    path: ["currentPassword"],
  })
  .refine((value) => !value.email || Boolean(value.currentPassword), {
    message: "修改邮箱需要提供当前密码",
    path: ["currentPassword"],
  });

export const PATCH = apiRoute(async (request: Request) => {
  const user = await requireUser();
  const input = updateSchema.parse(await request.json());
  const nextEmail = input.email?.trim().toLowerCase() ?? "";
  const emailChanged = Boolean(nextEmail && nextEmail !== user.email);

  if (input.newPassword || emailChanged) {
    const record = await prisma.user.findUnique({ where: { id: user.id } });
    if (!record?.passwordHash) {
      throw Errors.invalid("当前账号未设置本地密码，无法通过此页面修改密码或邮箱");
    }
    if (!(await verifyPassword(input.currentPassword ?? "", record.passwordHash))) {
      throw Errors.invalid("当前密码不正确");
    }
  }

  if (emailChanged) {
    const taken = await prisma.user.findUnique({
      where: { email: nextEmail },
      select: { id: true },
    });
    if (taken) throw Errors.conflict("该邮箱已被其他账号使用");
  }

  const data: Record<string, unknown> = {};
  if (input.name) data.name = input.name;
  if (emailChanged) data.email = nextEmail;
  if (input.newPassword) {
    data.passwordHash = await hashPassword(input.newPassword);
    data.tokenVersion = { increment: 1 };
  }

  const updated = await prisma.user.update({ where: { id: user.id }, data });
  if (emailChanged) {
    await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });
  }
  if (input.newPassword) {
    await setSessionCookie(updated.id, updated.tokenVersion);
  }

  await audit({
    userId: user.id,
    action: "auth.profile.update",
    resourceType: "user",
    resourceId: user.id,
    metadata: {
      nameChanged: Boolean(input.name),
      emailChanged,
      passwordChanged: Boolean(input.newPassword),
    },
  });

  return ok({
    user: {
      id: updated.id,
      username: updated.username,
      email: updated.email,
      name: updated.name,
      role: updated.role,
      quotaBytes: updated.quotaBytes,
      usedBytes: updated.usedBytes,
      status: updated.status,
    },
  });
});