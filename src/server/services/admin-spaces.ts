import { prisma } from "@/server/db/client";
import { audit } from "@/server/audit";
import { Errors } from "@/server/http/errors";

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
      createdAt: space.createdAt.toISOString(),
    })),
    total,
    page,
    pageSize,
  };
}

export async function transferSpace(
  adminId: string,
  spaceId: string,
  targetUserId: string,
) {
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