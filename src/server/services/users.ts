import { Prisma } from "@/generated/prisma";
import { prisma } from "@/server/db/client";
import { audit } from "@/server/audit";
import { deriveUsername, isValidUsername, normalizeUsername } from "@/server/auth/identifiers";
import { hashPassword } from "@/server/auth/password";
import { Errors } from "@/server/http/errors";
import { formatBytes, releaseBlobReference } from "./blobs";

const GB = 1024 * 1024 * 1024;

export type CreateUserInput = {
  username?: string;
  email: string;
  name: string;
  password: string;
  role: "admin" | "user";
  quotaBytes: number;
};

export async function listUsers(options?: {
  page?: number;
  pageSize?: number;
  query?: string;
  role?: string;
  status?: string;
}) {
  const page = Math.max(1, Math.floor(options?.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(options?.pageSize ?? 20)));
  const query = options?.query?.trim();
  const where: Prisma.UserWhereInput = {
    ...(options?.role ? { role: options.role } : {}),
    ...(options?.status ? { status: options.status } : {}),
  };
  if (query) {
    where.OR = [
      { username: { contains: query, mode: "insensitive" } },
      { email: { contains: query, mode: "insensitive" } },
      { name: { contains: query, mode: "insensitive" } },
    ];
  }

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        username: true,
        email: true,
        name: true,
        role: true,
        quotaBytes: true,
        usedBytes: true,
        status: true,
        createdAt: true,
        identities: { select: { provider: true } },
      },
    }),
  ]);

  return {
    users: users.map((user) => ({
      ...user,
      authProviders: user.identities.map((identity) => identity.provider),
      identities: undefined,
    })),
    total,
    page,
    pageSize,
  };
}

export async function listUserOptions() {
  return prisma.user.findMany({
    where: { status: "active" },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true },
  });
}

export async function createUser(actorId: string, input: CreateUserInput) {
  const email = input.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw Errors.conflict("该邮箱已被使用");

  const username = input.username?.trim()
    ? normalizeUsername(input.username)
    : deriveUsername(email);
  if (!isValidUsername(username)) {
    throw Errors.invalid("用户名需为 3-32 位，可包含字母、数字、点、下划线和连字符");
  }
  const usernameTaken = await prisma.user.findUnique({ where: { username } });
  if (usernameTaken) throw Errors.conflict("该用户名已被使用");

  const user = await prisma.user.create({
    data: {
      username,
      email,
      name: input.name.trim() || username,
      passwordHash: await hashPassword(input.password),
      role: input.role === "admin" ? "admin" : "user",
      quotaBytes: Math.max(input.quotaBytes, 1 * GB),
    },
  });

  await audit({
    userId: actorId,
    action: "admin.user.create",
    resourceType: "user",
    resourceId: user.id,
    metadata: {
      username: user.username,
      email: user.email,
      role: user.role,
      quotaBytes: user.quotaBytes,
    },
  });

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

export type UpdateUserInput = {
  email?: string;
  name?: string;
  quotaBytes?: number;
  status?: "active" | "disabled";
  role?: "admin" | "user";
  password?: string;
};

export async function updateUser(actorId: string, userId: string, input: UpdateUserInput) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw Errors.notFound("用户不存在");

  if (userId === actorId && input.status === "disabled") {
    throw Errors.invalid("不能禁用当前登录账号");
  }

  const data: Record<string, unknown> = {};
  if (input.email !== undefined) {
    const email = input.email.trim().toLowerCase();
    if (email !== user.email) {
      const taken = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (taken) throw Errors.conflict("该邮箱已被使用");
      data.email = email;
    }
  }
  if (input.name !== undefined) {
    // 留空时回退到用户名，与新建用户的规则保持一致。
    data.name = input.name.trim() || user.username || user.email;
  }
  if (input.quotaBytes !== undefined) {
    if (input.quotaBytes < user.usedBytes) {
      throw Errors.invalid(`配额不能低于已用空间 ${formatBytes(user.usedBytes)}`);
    }
    data.quotaBytes = input.quotaBytes;
  }
  if (input.status !== undefined) data.status = input.status;
  if (input.role !== undefined) data.role = input.role;
  if (input.password) {
    data.passwordHash = await hashPassword(input.password);
    data.tokenVersion = { increment: 1 };
  }

  const updated = await prisma.user.update({ where: { id: userId }, data });

  if (data.email) {
    await prisma.passwordResetToken.deleteMany({ where: { userId } });
  }

  await audit({
    userId: actorId,
    action: "admin.user.update",
    resourceType: "user",
    resourceId: updated.id,
    metadata: {
      username: updated.username,
      email: updated.email,
      changed: Object.keys(data).filter((key) => key !== "passwordHash"),
      passwordReset: Boolean(input.password),
    },
  });

  return {
    id: updated.id,
    username: updated.username,
    email: updated.email,
    name: updated.name,
    status: updated.status,
    role: updated.role,
  };
}

/**
 * 删除用户：
 * - 拥有团队空间的用户必须先转让或删除空间；
 * - 个人空间文件逻辑删除并释放 Blob 引用（清理物理文件）；
 * - 在其他团队空间创建的文件/文件夹保留，归属转移给空间拥有者并同步用量；
 * - 分享、收藏、通知、成员关系随用户级联删除，审计日志保留。
 */
export async function deleteUser(actorId: string, userId: string) {
  if (userId === actorId) throw Errors.invalid("不能删除当前登录账号");

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, usedBytes: true },
  });
  if (!user) throw Errors.notFound("用户不存在");

  const ownedSpaces = await prisma.space.findMany({
    where: { ownerId: userId },
    select: { id: true, name: true },
  });
  if (ownedSpaces.length > 0) {
    throw Errors.conflict(
      `该用户是 ${ownedSpaces.length} 个团队空间的拥有者（${ownedSpaces
        .map((space) => space.name)
        .join("、")}），请先在团队空间管理中转让或删除这些空间`,
    );
  }

  const spaceFiles = await prisma.file.findMany({
    where: { ownerId: userId, spaceId: { not: null } },
    select: { id: true, spaceId: true, size: true, space: { select: { ownerId: true } } },
  });
  const spaceFolders = await prisma.folder.findMany({
    where: { ownerId: userId, spaceId: { not: null } },
    select: { id: true, spaceId: true, space: { select: { ownerId: true } } },
  });

  const transferUsage = new Map<string, number>();
  const filesByOwner = new Map<string, string[]>();
  for (const file of spaceFiles) {
    const ownerId = file.space?.ownerId;
    if (!ownerId) continue;
    transferUsage.set(ownerId, (transferUsage.get(ownerId) ?? 0) + file.size);
    filesByOwner.set(ownerId, [...(filesByOwner.get(ownerId) ?? []), file.id]);
  }
  const foldersByOwner = new Map<string, string[]>();
  for (const folder of spaceFolders) {
    const ownerId = folder.space?.ownerId;
    if (!ownerId) continue;
    foldersByOwner.set(ownerId, [...(foldersByOwner.get(ownerId) ?? []), folder.id]);
  }

  const personalFiles = await prisma.file.findMany({
    where: { ownerId: userId, spaceId: null },
    select: { blobId: true, versions: { select: { blobId: true } } },
  });
  const blobIds = personalFiles.flatMap((file) => [
    file.blobId,
    ...file.versions.map((version) => version.blobId),
  ]);

  await prisma.$transaction(async (tx) => {
    for (const [ownerId, fileIds] of filesByOwner) {
      await tx.file.updateMany({ where: { id: { in: fileIds } }, data: { ownerId } });
    }
    for (const [ownerId, folderIds] of foldersByOwner) {
      await tx.folder.updateMany({ where: { id: { in: folderIds } }, data: { ownerId } });
    }
    for (const [ownerId, size] of transferUsage) {
      await tx.user.update({
        where: { id: ownerId },
        data: { usedBytes: { increment: size } },
      });
    }

    await tx.folder.deleteMany({ where: { ownerId: userId, spaceId: null } });
    await tx.file.deleteMany({ where: { ownerId: userId, spaceId: null } });
    await tx.user.delete({ where: { id: userId } });
  });

  for (const blobId of blobIds) {
    await releaseBlobReference(blobId);
  }

  await audit({
    userId: actorId,
    action: "admin.user.delete",
    resourceType: "user",
    resourceId: userId,
    metadata: {
      email: user.email,
      name: user.name,
      personalFiles: personalFiles.length,
      personalBlobs: blobIds.length,
      transferredFiles: spaceFiles.length,
      transferredFolders: spaceFolders.length,
    },
  });
}

function buildAuditLogWhere(
  action?: string,
  query?: string,
  from?: Date,
  to?: Date,
): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = {};
  if (action) where.action = action;
  if (query) {
    where.OR = [
      { ip: { contains: query } },
      { resourceType: { contains: query } },
      { resourceId: { contains: query } },
      { metadata: { contains: query } },
      { user: { is: { name: { contains: query } } } },
      { user: { is: { email: { contains: query } } } },
    ];
  }
  if (from || to) {
    where.createdAt = {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {}),
    };
  }
  return where;
}

export async function listAuditLogs(
  page: number,
  pageSize: number,
  action?: string,
  query?: string,
  from?: Date,
  to?: Date,
) {
  const where = buildAuditLogWhere(action, query, from, to);

  const [total, rows] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { user: { select: { email: true, name: true } } },
    }),
  ]);

  return { total, page, pageSize, rows };
}

export async function clearAuditLogs(
  action?: string,
  query?: string,
  from?: Date,
  to?: Date,
): Promise<number> {
  const result = await prisma.auditLog.deleteMany({
    where: buildAuditLogWhere(action, query, from, to),
  });
  return result.count;
}

function dayKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dayLabel(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export async function getOverview() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const since = new Date(today);
  since.setDate(today.getDate() - 6);

  const [userCount, fileCount, folderCount, storage, activeShares, shareEvents] = await Promise.all(
    [
      prisma.user.count(),
      prisma.file.count({ where: { deletedAt: null } }),
      prisma.folder.count({ where: { deletedAt: null } }),
      prisma.blob.aggregate({ _sum: { size: true }, _count: true }),
      prisma.share.count(),
      prisma.auditLog.findMany({
        where: {
          action: { in: ["share.view", "share.download"] },
          createdAt: { gte: since },
        },
        select: { action: true, createdAt: true },
      }),
    ],
  );

  const buckets = new Map<
    string,
    { date: string; label: string; visits: number; downloads: number }
  >();
  for (let offset = 0; offset < 7; offset += 1) {
    const day = new Date(since);
    day.setDate(since.getDate() + offset);
    buckets.set(dayKey(day), {
      date: dayKey(day),
      label: dayLabel(day),
      visits: 0,
      downloads: 0,
    });
  }

  for (const event of shareEvents) {
    const bucket = buckets.get(dayKey(event.createdAt));
    if (!bucket) continue;
    if (event.action === "share.view") bucket.visits += 1;
    if (event.action === "share.download") bucket.downloads += 1;
  }

  const shareTrend = Array.from(buckets.values());
  return {
    userCount,
    fileCount,
    folderCount,
    physicalBytes: storage._sum.size ?? 0,
    blobCount: storage._count,
    shareCount: activeShares,
    shareTrend,
    shareVisits7d: shareTrend.reduce((total, item) => total + item.visits, 0),
    shareDownloads7d: shareTrend.reduce((total, item) => total + item.downloads, 0),
  };
}
