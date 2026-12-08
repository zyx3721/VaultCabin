import { prisma } from "@/server/db/client";
import { audit } from "@/server/audit";
import { Errors } from "@/server/http/errors";
import { formatBytes } from "@/lib/format";

const GB = 1024 ** 3;
const MIN_SPACE_QUOTA = 1 * GB;

export async function listAdminSpaces(options?: {
  page?: number;
  pageSize?: number;
  query?: string;
}) {
  const page = Math.max(1, Math.floor(options?.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(options?.pageSize ?? 20)));
  const query = options?.query?.trim();
  const where = query
    ? {
        OR: [
          { name: { contains: query, mode: "insensitive" as const } },
          { owner: { is: { name: { contains: query, mode: "insensitive" as const } } } },
          { owner: { is: { email: { contains: query, mode: "insensitive" as const } } } },
        ],
      }
    : {};

  const [total, spaces] = await Promise.all([
    prisma.space.count({ where }),
    prisma.space.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        owner: { select: { id: true, name: true, email: true } },
        _count: { select: { members: true, folders: true, files: true } },
      },
    }),
  ]);

  return {
    spaces: spaces.map((space) => ({
      id: space.id,
      name: space.name,
      ownerId: space.ownerId,
      ownerName: space.owner.name,
      ownerEmail: space.owner.email,
      memberCount: space._count.members,
      folderCount: space._count.folders,
      fileCount: space._count.files,
      quotaBytes: space.quotaBytes,
      usedBytes: space.usedBytes,
      createdAt: space.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize,
  };
}

function normalizeQuota(value: number): number {
  if (!Number.isFinite(value)) throw Errors.invalid("空间配额不合法");
  const quota = Math.floor(value);
  if (quota < MIN_SPACE_QUOTA) {
    throw Errors.invalid(`空间配额不能低于 ${formatBytes(MIN_SPACE_QUOTA)}`);
  }
  return quota;
}

export async function createAdminSpace(
  adminId: string,
  input: { name: string; ownerId: string; quotaBytes: number },
) {
  const name = input.name.trim();
  if (!name) throw Errors.invalid("空间名称不能为空");
  if (name.length > 60) throw Errors.invalid("空间名称不能超过 60 个字符");
  const quotaBytes = normalizeQuota(input.quotaBytes);

  const owner = await prisma.user.findUnique({
    where: { id: input.ownerId },
    select: { id: true, name: true, status: true },
  });
  if (!owner) throw Errors.notFound("空间拥有者不存在");
  if (owner.status !== "active") throw Errors.invalid("空间拥有者账号已被禁用");

  const space = await prisma.space.create({
    data: { name, ownerId: owner.id, quotaBytes },
  });

  await audit({
    userId: adminId,
    action: "space.create",
    resourceType: "space",
    resourceId: space.id,
    metadata: { name: space.name, ownerId: owner.id, quotaBytes, adminCreated: true },
  });

  return {
    id: space.id,
    name: space.name,
    ownerId: space.ownerId,
    quotaBytes: space.quotaBytes,
    usedBytes: space.usedBytes,
    ownerName: owner.name,
  };
}

export async function updateSpaceQuota(adminId: string, spaceId: string, value: number) {
  const quotaBytes = normalizeQuota(value);
  const space = await prisma.space.findUnique({
    where: { id: spaceId },
    select: { id: true, name: true, quotaBytes: true, usedBytes: true },
  });
  if (!space) throw Errors.notFound("空间不存在");

  const updatedCount = await prisma.$executeRaw`
    UPDATE "space"
    SET "quotaBytes" = CAST(${quotaBytes} AS double precision)
    WHERE "id" = ${spaceId}
      AND "usedBytes" <= CAST(${quotaBytes} AS double precision)
  `;
  if (updatedCount !== 1) {
    const current = await prisma.space.findUnique({
      where: { id: spaceId },
      select: { usedBytes: true },
    });
    if (!current) throw Errors.notFound("空间不存在");
    throw Errors.invalid(`配额不能低于已用空间 ${formatBytes(current.usedBytes)}`);
  }

  const updated = await prisma.space.findUniqueOrThrow({
    where: { id: spaceId },
    select: { id: true, name: true, quotaBytes: true, usedBytes: true },
  });

  await audit({
    userId: adminId,
    action: "space.quota.update",
    resourceType: "space",
    resourceId: spaceId,
    metadata: {
      name: space.name,
      oldQuotaBytes: space.quotaBytes,
      newQuotaBytes: updated.quotaBytes,
      usedBytes: updated.usedBytes,
    },
  });

  return {
    id: updated.id,
    name: updated.name,
    quotaBytes: updated.quotaBytes,
    usedBytes: updated.usedBytes,
  };
}

export async function transferSpace(adminId: string, spaceId: string, targetUserId: string) {
  const space = await prisma.space.findUnique({
    where: { id: spaceId },
    select: { id: true, name: true, ownerId: true },
  });
  if (!space) throw Errors.notFound("空间不存在");
  if (space.ownerId === targetUserId) throw Errors.invalid("目标用户已是空间拥有者");

  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, name: true, status: true },
  });
  if (!target) throw Errors.notFound("目标用户不存在");
  if (target.status !== "active") throw Errors.invalid("目标用户已被禁用");

  await prisma.$transaction(async (tx) => {
    // 新拥有者不需要保留成员记录，避免角色冲突。
    await tx.spaceMember.deleteMany({ where: { spaceId, userId: targetUserId } });
    await tx.space.update({ where: { id: spaceId }, data: { ownerId: targetUserId } });
    // 原拥有者转让后失去空间访问权限，其默认空间需要同步清除。
    await tx.user.updateMany({
      where: { id: space.ownerId, defaultSpaceId: spaceId },
      data: { defaultSpaceId: null },
    });
  });

  await audit({
    userId: adminId,
    action: "space.transfer",
    resourceType: "space",
    resourceId: spaceId,
    metadata: { name: space.name, from: space.ownerId, to: targetUserId, toName: target.name },
  });

  return { id: spaceId, name: space.name, ownerId: targetUserId };
}
