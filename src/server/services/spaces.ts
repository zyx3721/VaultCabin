import { audit } from "@/server/audit";
import { prisma } from "@/server/db/client";
import { Errors } from "@/server/http/errors";
import { SPACE_ROLE_LABEL } from "@/lib/spaces";
import { releaseBlobReference } from "./blobs";
import { createNotification } from "./notifications";
import { releaseUserQuota } from "./quota";
import { cleanupUpload } from "@/server/storage/local";

export type SpaceRole = "owner" | "admin" | "editor" | "viewer";

const WRITE_ROLES: SpaceRole[] = ["owner", "admin", "editor"];
const MANAGE_ROLES: SpaceRole[] = ["owner", "admin"];

export type AccessScope = {
  userId: string;
  spaceId: string | null;
  role: SpaceRole;
};

export function isSpaceWriteRole(role: SpaceRole): boolean {
  return WRITE_ROLES.includes(role);
}

export function isSpaceManageRole(role: SpaceRole): boolean {
  return MANAGE_ROLES.includes(role);
}

export async function resolveScope(
  userId: string,
  spaceId?: string | null,
): Promise<AccessScope> {
  if (!spaceId) {
    return { userId, spaceId: null, role: "owner" };
  }

  const role = await getSpaceRole(userId, spaceId);
  if (!role) throw Errors.forbidden("没有该空间的访问权限");
  return { userId, spaceId, role };
}

export function assertScopeWrite(scope: AccessScope): void {
  if (!isSpaceWriteRole(scope.role)) {
    throw Errors.forbidden("当前角色为只读，无法执行该操作");
  }
}

export function assertScopeManage(scope: AccessScope): void {
  if (!isSpaceManageRole(scope.role)) {
    throw Errors.forbidden("只有空间管理员可以执行该操作");
  }
}

export async function getUserSpaces(userId: string) {
  const [owned, memberships] = await Promise.all([
    prisma.space.findMany({ where: { ownerId: userId }, orderBy: { createdAt: "asc" } }),
    prisma.spaceMember.findMany({
      where: { userId },
      include: { space: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const merged = new Map<
    string,
    { id: string; name: string; role: SpaceRole; ownerId: string }
  >();

  for (const space of owned) {
    merged.set(space.id, {
      id: space.id,
      name: space.name,
      role: "owner",
      ownerId: space.ownerId,
    });
  }
  for (const membership of memberships) {
    merged.set(membership.space.id, {
      id: membership.space.id,
      name: membership.space.name,
      role: membership.role === "admin" || membership.role === "editor" ? membership.role : "viewer",
      ownerId: membership.space.ownerId,
    });
  }

  return [...merged.values()];
}

/**
 * 空间列表与用户默认空间一起返回。
 * 默认空间只在用户仍有访问权限时生效，避免成员被移除后仍被重定向到无权空间。
 */
export async function getSpacesOverview(userId: string) {
  const [spaces, user] = await Promise.all([
    getUserSpaces(userId),
    prisma.user.findUnique({
      where: { id: userId },
      select: { defaultSpaceId: true },
    }),
  ]);
  const stored = user?.defaultSpaceId ?? null;
  return {
    spaces,
    defaultSpaceId: stored && spaces.some((space) => space.id === stored) ? stored : null,
  };
}

/** 设置进入「我的文件」时的默认空间；传 null 表示回到个人空间。 */
export async function setDefaultSpace(userId: string, spaceId: string | null) {
  if (spaceId) {
    const role = await getSpaceRole(userId, spaceId);
    if (!role) throw Errors.forbidden("没有该空间的访问权限");
  }

  await prisma.user.update({
    where: { id: userId },
    data: { defaultSpaceId: spaceId },
  });

  await audit({
    userId,
    action: "space.default.update",
    resourceType: "user",
    resourceId: userId,
    metadata: { spaceId },
  });

  return { defaultSpaceId: spaceId };
}

export async function getSpaceRole(
  userId: string,
  spaceId: string,
): Promise<SpaceRole | null> {
  const space = await prisma.space.findUnique({
    where: { id: spaceId },
    select: { ownerId: true },
  });
  if (!space) return null;
  if (space.ownerId === userId) return "owner";

  const member = await prisma.spaceMember.findUnique({
    where: { spaceId_userId: { spaceId, userId } },
  });
  if (!member) return null;
  return member.role === "admin" || member.role === "editor" ? member.role : "viewer";
}

export async function getSpaceOrThrow(spaceId: string) {
  const space = await prisma.space.findUnique({ where: { id: spaceId } });
  if (!space) throw Errors.notFound("空间不存在");
  return space;
}

export async function createSpace(userId: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw Errors.invalid("空间名称不能为空");
  if (trimmed.length > 60) throw Errors.invalid("空间名称不能超过 60 个字符");

  const space = await prisma.space.create({
    data: { name: trimmed, ownerId: userId },
  });

  await audit({
    userId,
    action: "space.create",
    resourceType: "space",
    resourceId: space.id,
    metadata: { name: space.name },
  });

  return { id: space.id, name: space.name, role: "owner" as const, ownerId: space.ownerId };
}

export async function renameSpace(userId: string, spaceId: string, name: string) {
  const scope = await resolveScope(userId, spaceId);
  assertScopeManage(scope);

  const trimmed = name.trim();
  if (!trimmed) throw Errors.invalid("空间名称不能为空");
  if (trimmed.length > 60) throw Errors.invalid("空间名称不能超过 60 个字符");

  const space = await getSpaceOrThrow(spaceId);
  const updated = await prisma.space.update({ where: { id: spaceId }, data: { name: trimmed } });

  await audit({
    userId,
    action: "space.rename",
    resourceType: "space",
    resourceId: spaceId,
    metadata: { oldName: space.name, newName: updated.name },
  });

  return updated;
}

/**
 * 删除团队空间：仅拥有者可操作。
 * 空间内文件不进入回收站，Blob 引用归零后立即清理物理文件；
 * 分享、收藏、版本与上传会话随空间级联删除。
 */
export async function deleteSpace(
  userId: string,
  spaceId: string,
  options?: { allowAdmin?: boolean },
) {
  const space = await prisma.space.findUnique({
    where: { id: spaceId },
    select: { id: true, name: true, ownerId: true },
  });
  if (!space) throw Errors.notFound("空间不存在");
  if (!options?.allowAdmin && space.ownerId !== userId) {
    throw Errors.forbidden("只有空间拥有者可以删除空间");
  }

  const files = await prisma.file.findMany({
    where: { spaceId },
    select: {
      id: true,
      ownerId: true,
      size: true,
      blobId: true,
      versions: { select: { blobId: true, size: true } },
    },
  });

  const usageByOwner = new Map<string, number>();
  for (const file of files) {
    const size = file.size + file.versions.reduce((sum, version) => sum + version.size, 0);
    usageByOwner.set(file.ownerId, (usageByOwner.get(file.ownerId) ?? 0) + size);
  }
  const totalSize = [...usageByOwner.values()].reduce((sum, size) => sum + size, 0);
  const blobIds = files.flatMap((file) => [
    file.blobId,
    ...file.versions.map((version) => version.blobId),
  ]);
  const uploadSessions = await prisma.uploadSession.findMany({
    where: { spaceId },
    select: { id: true },
  });

  await prisma.$transaction(async (tx) => {
    for (const [ownerId, size] of usageByOwner) {
      await releaseUserQuota(tx, ownerId, size);
    }
    await tx.uploadSession.deleteMany({ where: { spaceId } });
    await tx.space.delete({ where: { id: spaceId } });
  });

  for (const blobId of blobIds) {
    await releaseBlobReference(blobId);
  }
  for (const session of uploadSessions) {
    try {
      await cleanupUpload(session.id);
    } catch (error) {
      console.error(`[storage] 清理空间上传临时目录失败：${session.id}`, error);
    }
  }

  await audit({
    userId,
    action: "space.delete",
    resourceType: "space",
    resourceId: space.id,
    metadata: {
      name: space.name,
      files: files.length,
      size: totalSize,
      adminDelete: Boolean(options?.allowAdmin),
    },
  });

  return { id: space.id, name: space.name };
}

/**
 * 邀请成员时按邮箱或姓名联想已注册用户。
 * 仅空间管理者可用，并排除空间拥有者与现有成员。
 */
export async function searchSpaceMemberCandidates(
  userId: string,
  spaceId: string,
  query: string,
  limit = 8,
) {
  const scope = await resolveScope(userId, spaceId);
  assertScopeManage(scope);

  const keyword = query.trim();
  if (!keyword) return [];

  const [space, members] = await Promise.all([
    getSpaceOrThrow(spaceId),
    prisma.spaceMember.findMany({
      where: { spaceId },
      select: { userId: true },
    }),
  ]);
  const excludedUserIds = [space.ownerId, ...members.map((member) => member.userId)];

  return prisma.user.findMany({
    where: {
      status: "active",
      id: { notIn: excludedUserIds },
      OR: [
        { email: { contains: keyword, mode: "insensitive" } },
        { name: { contains: keyword, mode: "insensitive" } },
      ],
    },
    select: { id: true, email: true, name: true },
    orderBy: [{ email: "asc" }],
    take: Math.min(20, Math.max(1, limit)),
  });
}

export async function listSpaceMembers(
  userId: string,
  spaceId: string,
  options?: { page?: number; pageSize?: number },
) {
  const scope = await resolveScope(userId, spaceId);
  const space = await getSpaceOrThrow(spaceId);
  const page = Math.max(1, Math.floor(options?.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(options?.pageSize ?? 20)));

  const [total, members, owner] = await Promise.all([
    prisma.spaceMember.count({ where: { spaceId } }),
    prisma.spaceMember.findMany({
      where: { spaceId },
      include: { user: { select: { id: true, email: true, name: true } } },
      orderBy: { createdAt: "asc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.user.findUnique({
      where: { id: space.ownerId },
      select: { id: true, email: true, name: true },
    }),
  ]);

  return {
    myRole: scope.role,
    owner: owner
      ? { id: "owner", userId: owner.id, email: owner.email, name: owner.name, role: "owner" }
      : null,
    members: members.map((member) => ({
      id: member.id,
      userId: member.user.id,
      email: member.user.email,
      name: member.user.name,
      role: member.role,
    })),
    total,
    page,
    pageSize,
  };
}

export async function addSpaceMember(
  userId: string,
  spaceId: string,
  email: string,
  role: string,
) {
  const scope = await resolveScope(userId, spaceId);
  assertScopeManage(scope);

  if (!["admin", "editor", "viewer"].includes(role)) {
    throw Errors.invalid("成员角色不合法");
  }

  const target = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true, status: true, email: true },
  });
  if (!target) throw Errors.notFound("该邮箱尚未注册");
  if (target.status !== "active") throw Errors.invalid("该用户已被禁用");

  const [space, inviter] = await Promise.all([
    getSpaceOrThrow(spaceId),
    prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, email: true },
    }),
  ]);
  if (space.ownerId === target.id) throw Errors.invalid("空间拥有者无需添加");

  const existing = await prisma.spaceMember.findUnique({
    where: { spaceId_userId: { spaceId, userId: target.id } },
  });
  if (existing) throw Errors.conflict("该成员已在空间中");

  const member = await prisma.spaceMember.create({
    data: { spaceId, userId: target.id, role },
  });

  await audit({
    userId,
    action: "space.member.add",
    resourceType: "space",
    resourceId: spaceId,
    metadata: { email: target.email, role, memberUserId: target.id },
  });

  await createNotification({
    userId: target.id,
    type: "space.invite",
    title: "你已加入团队空间",
    body: `${inviter?.name || inviter?.email || "空间管理员"}邀请你加入「${space.name}」，你的角色为${SPACE_ROLE_LABEL[role as SpaceRole]}。`,
    link: `/?space=${spaceId}`,
  });

  return { id: member.id, userId: target.id, role: member.role };
}

export async function updateSpaceMemberRole(
  userId: string,
  spaceId: string,
  memberId: string,
  role: string,
) {
  const scope = await resolveScope(userId, spaceId);
  assertScopeManage(scope);

  if (!["admin", "editor", "viewer"].includes(role)) {
    throw Errors.invalid("成员角色不合法");
  }

  const member = await prisma.spaceMember.findFirst({
    where: { id: memberId, spaceId },
  });
  if (!member) throw Errors.notFound("成员不存在");

  const previousRole = member.role;
  const updated = await prisma.spaceMember.update({
    where: { id: member.id },
    data: { role },
  });

  await audit({
    userId,
    action: "space.member.update",
    resourceType: "space",
    resourceId: spaceId,
    metadata: { memberUserId: member.userId, oldRole: previousRole, newRole: role },
  });

  return updated;
}

async function revokeMemberShares(userId: string, spaceId: string): Promise<number> {
  const shares = await prisma.share.findMany({
    where: {
      ownerId: userId,
      OR: [{ file: { is: { spaceId } } }, { folder: { is: { spaceId } } }],
    },
    select: { id: true },
  });
  if (shares.length > 0) {
    await prisma.share.deleteMany({ where: { id: { in: shares.map((share) => share.id) } } });
  }
  return shares.length;
}

export async function leaveSpace(userId: string, spaceId: string): Promise<void> {
  const scope = await resolveScope(userId, spaceId);
  if (scope.role === "owner") {
    throw Errors.forbidden("空间拥有者需先转让或删除空间");
  }

  const revokedShares = await revokeMemberShares(userId, spaceId);
  await prisma.$transaction([
    prisma.spaceMember.deleteMany({ where: { spaceId, userId } }),
    prisma.user.updateMany({
      where: { id: userId, defaultSpaceId: spaceId },
      data: { defaultSpaceId: null },
    }),
  ]);

  await audit({
    userId,
    action: "space.member.leave",
    resourceType: "space",
    resourceId: spaceId,
    metadata: { revokedShares },
  });
}

export async function removeSpaceMember(
  userId: string,
  spaceId: string,
  memberId: string,
) {
  const scope = await resolveScope(userId, spaceId);
  assertScopeManage(scope);

  const member = await prisma.spaceMember.findFirst({
    where: { id: memberId, spaceId },
  });
  if (!member) throw Errors.notFound("成员不存在");

  // 成员被移出空间后，其在本空间创建的分享应同步失效。
  const revokedShares = await revokeMemberShares(member.userId, spaceId);

  await prisma.$transaction([
    prisma.spaceMember.delete({ where: { id: member.id } }),
    prisma.user.updateMany({
      where: { id: member.userId, defaultSpaceId: spaceId },
      data: { defaultSpaceId: null },
    }),
  ]);

  await audit({
    userId,
    action: "space.member.remove",
    resourceType: "space",
    resourceId: spaceId,
    metadata: {
      memberUserId: member.userId,
      role: member.role,
      revokedShares,
    },
  });
}

/** 用户可访问的空间 ID（拥有的 + 加入的），用于最近访问/收藏过滤。 */
export async function getUserSpaceIds(userId: string): Promise<string[]> {
  const [owned, memberships] = await Promise.all([
    prisma.space.findMany({ where: { ownerId: userId }, select: { id: true } }),
    prisma.spaceMember.findMany({ where: { userId }, select: { spaceId: true } }),
  ]);

  return [...owned.map((space) => space.id), ...memberships.map((item) => item.spaceId)];
}