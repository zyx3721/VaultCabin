import { randomBytes } from "node:crypto";
import { Prisma, type Share } from "@/generated/prisma";
import { prisma } from "@/server/db/client";
import { audit } from "@/server/audit";
import { buildPathsForItems, getAccessibleFile, getAccessibleFolder, scopeWhere } from "./files";
import { createNotification, createShareDownloadNotification } from "./notifications";
import { assertScopeManage, getSpaceOrThrow, resolveScope, type AccessScope } from "./spaces";
import { generateShareCode, hashPassword, verifyPassword } from "@/server/auth/password";
import { decryptSecret, encryptSecret } from "@/server/auth/secrets";
import { verifyShareAccess } from "@/server/auth/session";
import { AppError, Errors } from "@/server/http/errors";

export type CreateShareInput = {
  fileId?: string | null;
  folderId?: string | null;
  password?: string | null;
  expiresInDays?: number | null;
  maxDownloads?: number | null;
};

const shareInclude = {
  file: {
    select: {
      name: true,
      deletedAt: true,
      size: true,
      spaceId: true,
      folderId: true,
      space: { select: { name: true } },
    },
  },
  folder: {
    select: {
      name: true,
      deletedAt: true,
      spaceId: true,
      parentId: true,
      space: { select: { name: true } },
    },
  },
  owner: { select: { name: true, email: true } },
} satisfies Prisma.ShareInclude;

type ShareWithRelations = Prisma.ShareGetPayload<{ include: typeof shareInclude }>;

function mapShare(share: ShareWithRelations, viewerId: string) {
  const targetDeleted = share.file ? Boolean(share.file.deletedAt) : Boolean(share.folder?.deletedAt);
  const expired = Boolean(share.expiresAt && share.expiresAt < new Date());
  const exhausted = Boolean(share.maxDownloads && share.downloadCount >= share.maxDownloads);
  let accessCode: string | null = null;
  if (share.accessCode) {
    try {
      accessCode = decryptSecret(share.accessCode);
    } catch (error) {
      console.error("[shares] 无法解密分享提取码", error);
    }
  }

  return {
    id: share.id,
    token: share.token,
    kind: share.fileId ? ("file" as const) : ("folder" as const),
    name: share.file?.name ?? share.folder?.name ?? "已删除",
    path: share.file?.name ?? share.folder?.name ?? "已删除",
    size: share.file?.size ?? null,
    spaceId: share.file?.spaceId ?? share.folder?.spaceId ?? null,
    spaceName: share.file?.space?.name ?? share.folder?.space?.name ?? null,
    ownerId: share.ownerId,
    ownerName: share.owner.name,
    ownerEmail: share.owner.email,
    isOwner: share.ownerId === viewerId,
    hasPassword: Boolean(share.passwordHash),
    accessCode,
    expiresAt: share.expiresAt,
    maxDownloads: share.maxDownloads,
    downloadCount: share.downloadCount,
    viewCount: 0,
    lastAccessedAt: null as string | null,
    createdAt: share.createdAt,
    status: targetDeleted ? "invalid" : expired ? "expired" : exhausted ? "exhausted" : "active",
  };
}

type ShareStats = { viewCount: number; lastAccessedAt: string | null };

async function loadShareStats(shareIds: string[]): Promise<Map<string, ShareStats>> {
  const stats = new Map<string, ShareStats>();
  if (shareIds.length === 0) return stats;

  const rows = await prisma.auditLog.groupBy({
    by: ["resourceId", "action"],
    where: {
      resourceType: "share",
      resourceId: { in: shareIds },
      action: { in: ["share.view", "share.download"] },
    },
    _count: { _all: true },
    _max: { createdAt: true },
  });

  for (const row of rows) {
    if (!row.resourceId) continue;
    const current = stats.get(row.resourceId) ?? { viewCount: 0, lastAccessedAt: null };
    if (row.action === "share.view") current.viewCount += row._count._all;
    const at = row._max.createdAt?.toISOString() ?? null;
    if (at && (!current.lastAccessedAt || at > current.lastAccessedAt)) {
      current.lastAccessedAt = at;
    }
    stats.set(row.resourceId, current);
  }
  return stats;
}

async function mapSharesWithStats(
  shares: ShareWithRelations[],
  viewerId: string,
): Promise<Array<ReturnType<typeof mapShare> & ShareStats>> {
  const [stats, paths] = await Promise.all([
    loadShareStats(shares.map((share) => share.id)),
    buildPathsForItems(
      shares.map((share) =>
        share.file
          ? { id: share.id, name: share.file.name, folderId: share.file.folderId }
          : share.folder
            ? { id: share.id, name: share.folder.name, parentId: share.folder.parentId }
            : { id: share.id, name: "已删除" },
      ),
    ),
  ]);
  return shares.map((share) => ({
    ...mapShare(share, viewerId),
    path: paths.get(share.id) ?? share.file?.name ?? share.folder?.name ?? "已删除",
    ...(stats.get(share.id) ?? {}),
  }));
}

function shareToken(): string {
  return randomBytes(8).toString("base64url");
}

export async function createShare(userId: string, input: CreateShareInput) {
  const { fileId, folderId } = input;
  if ((!fileId && !folderId) || (fileId && folderId)) {
    throw Errors.invalid("请选择要分享的文件或文件夹");
  }

  let targetName = "";
  if (fileId) {
    const file = await getAccessibleFile(userId, fileId, "write");
    targetName = file.name;
  } else if (folderId) {
    const folder = await getAccessibleFolder(userId, folderId, "write");
    targetName = folder.name;
  }

  const expiresAt =
    input.expiresInDays && input.expiresInDays > 0
      ? new Date(Date.now() + Math.min(input.expiresInDays, 365) * 24 * 60 * 60 * 1000)
      : null;

  const maxDownloads =
    input.maxDownloads && input.maxDownloads > 0
      ? Math.min(Math.floor(input.maxDownloads), 10000)
      : null;

  const customCode = input.password?.trim();
  if (customCode && !/^[A-Za-z0-9]{4,16}$/.test(customCode)) {
    throw Errors.invalid("提取码需为 4-16 位字母或数字");
  }
  const plainCode = customCode || generateShareCode();
  const passwordHash = await hashPassword(plainCode);

  const share = await prisma.share.create({
    data: {
      token: shareToken(),
      ownerId: userId,
      fileId: fileId ?? null,
      folderId: folderId ?? null,
      passwordHash,
      accessCode: encryptSecret(plainCode),
      expiresAt,
      maxDownloads,
    },
  });

  await audit({
    userId,
    action: "share.create",
    resourceType: "share",
    resourceId: share.id,
    metadata: { fileName: targetName, kind: fileId ? "file" : "folder", hasPassword: Boolean(passwordHash), expiresAt, maxDownloads },
  });

  return {
    id: share.id,
    token: share.token,
    code: plainCode,
    expiresAt: share.expiresAt,
    maxDownloads: share.maxDownloads,
    fileName: targetName,
    kind: fileId ? ("file" as const) : ("folder" as const),
  };
}

export async function listShares(
  userId: string,
  options?: { page?: number; pageSize?: number },
) {
  const page = Math.max(1, Math.floor(options?.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(options?.pageSize ?? 20)));
  const where = { ownerId: userId };
  const [total, shares] = await Promise.all([
    prisma.share.count({ where }),
    prisma.share.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: shareInclude,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    shares: await mapSharesWithStats(shares, userId),
    total,
    page,
    pageSize,
  };
}

/** 空间拥有者/管理员查看该空间内全部成员的分享。 */
export async function listSpaceShares(
  userId: string,
  spaceId: string,
  options?: { page?: number; pageSize?: number },
) {
  const scope = await resolveScope(userId, spaceId);
  assertScopeManage(scope);
  const space = await getSpaceOrThrow(spaceId);
  const page = Math.max(1, Math.floor(options?.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(options?.pageSize ?? 20)));
  const where = {
    OR: [{ file: { is: { spaceId } } }, { folder: { is: { spaceId } } }],
  };
  const [total, shares] = await Promise.all([
    prisma.share.count({ where }),
    prisma.share.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: shareInclude,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  return {
    space: { id: space.id, name: space.name },
    shares: await mapSharesWithStats(shares, userId),
    total,
    page,
    pageSize,
  };
}

/** 管理员全局分享视图：按目标名称或分享人搜索。 */
export async function listAdminShares(options?: {
  page?: number;
  pageSize?: number;
  query?: string;
}) {
  const page = Math.max(1, Math.floor(options?.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(options?.pageSize ?? 20)));
  const query = options?.query?.trim();
  const where: Prisma.ShareWhereInput = query
    ? {
        OR: [
          { owner: { is: { name: { contains: query, mode: "insensitive" } } } },
          { owner: { is: { email: { contains: query, mode: "insensitive" } } } },
          { file: { is: { name: { contains: query, mode: "insensitive" } } } },
          { folder: { is: { name: { contains: query, mode: "insensitive" } } } },
        ],
      }
    : {};

  const [total, shares] = await Promise.all([
    prisma.share.count({ where }),
    prisma.share.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: shareInclude,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);

  const mapped = await mapSharesWithStats(shares, "");
  return {
    // 管理员视图不展示提取码明文。
    shares: mapped.map((share) => ({ ...share, accessCode: null })),
    total,
    page,
    pageSize,
  };
}

export type UpdateShareInput = {
  expiresInDays?: number | null;
  maxDownloads?: number | null;
  resetDownloadCount?: boolean;
  regeneratePassword?: boolean;
  password?: string;
};

async function getManageableShare(
  userId: string,
  shareId: string,
  options?: { allowAdmin?: boolean },
) {
  const share = await prisma.share.findUnique({
    where: { id: shareId },
    select: {
      id: true,
      ownerId: true,
      file: { select: { name: true, spaceId: true, space: { select: { name: true } } } },
      folder: { select: { name: true, spaceId: true, space: { select: { name: true } } } },
    },
  });
  if (!share) throw Errors.notFound("分享不存在");

  const spaceId = share.file?.spaceId ?? share.folder?.spaceId ?? null;
  let managerOverride = false;
  let adminOverride = false;
  if (share.ownerId !== userId) {
    if (options?.allowAdmin) {
      managerOverride = true;
      adminOverride = true;
    } else {
      if (!spaceId) throw Errors.forbidden("只能管理自己创建的分享");
      const scope = await resolveScope(userId, spaceId);
      assertScopeManage(scope);
      managerOverride = true;
    }
  }

  return { share, spaceId, managerOverride, adminOverride };
}

export async function deleteShare(
  userId: string,
  shareId: string,
  options?: { allowAdmin?: boolean },
): Promise<void> {
  const { share, spaceId, managerOverride, adminOverride } = await getManageableShare(
    userId,
    shareId,
    options,
  );

  await prisma.share.delete({ where: { id: share.id } });

  await audit({
    userId,
    action: "share.delete",
    resourceType: "share",
    resourceId: share.id,
    metadata: {
      ownerId: share.ownerId,
      spaceId,
      managerOverride,
      adminOverride,
    },
  });

  if (managerOverride) {
    const spaceName = share.file?.space?.name ?? share.folder?.space?.name ?? "团队空间";
    const targetName = share.file?.name ?? share.folder?.name ?? "分享内容";
    await createNotification({
      userId: share.ownerId,
      type: "share.revoked",
      title: "分享已被取消",
      body: `你在「${spaceName}」创建的分享「${targetName}」已被${adminOverride ? "系统管理员" : "空间管理员"}取消。`,
      link: "/shares",
    });
  }
}

export async function updateShare(userId: string, shareId: string, input: UpdateShareInput) {
  const { share, spaceId, managerOverride } = await getManageableShare(userId, shareId);

  const data: Prisma.ShareUpdateInput = {};
  const changed: string[] = [];
  let code: string | null = null;

  if (input.expiresInDays !== undefined) {
    data.expiresAt =
      input.expiresInDays === null
        ? null
        : new Date(Date.now() + Math.min(input.expiresInDays, 365) * 24 * 60 * 60 * 1000);
    changed.push("expiresAt");
  }

  if (input.maxDownloads !== undefined) {
    data.maxDownloads =
      input.maxDownloads === null ? null : Math.min(Math.floor(input.maxDownloads), 10000);
    changed.push("maxDownloads");
  }

  if (input.resetDownloadCount) {
    data.downloadCount = 0;
    changed.push("downloadCount");
  }

  if (input.password) {
    const customCode = input.password.trim();
    if (!/^[A-Za-z0-9]{4,16}$/.test(customCode)) {
      throw Errors.invalid("提取码需为 4-16 位字母或数字");
    }
    code = customCode;
    data.passwordHash = await hashPassword(customCode);
    data.accessCode = encryptSecret(customCode);
    changed.push("password");
  } else if (input.regeneratePassword) {
    code = generateShareCode(8);
    data.passwordHash = await hashPassword(code);
    data.accessCode = encryptSecret(code);
    changed.push("password");
  }

  if (changed.length === 0) throw Errors.invalid("没有需要更新的内容");

  const updated = await prisma.share.update({
    where: { id: share.id },
    data,
    include: shareInclude,
  });

  await audit({
    userId,
    action: "share.update",
    resourceType: "share",
    resourceId: share.id,
    metadata: {
      ownerId: share.ownerId,
      spaceId,
      managerOverride,
      changed,
    },
  });

  return { share: mapShare(updated, userId), code };
}

/** 校验分享可用性并返回记录（目标已删除视为失效）。 */
export async function getShareOrThrow(token: string) {
  const share = await prisma.share.findUnique({
    where: { token },
    include: {
      file: true,
      folder: true,
      owner: { select: { name: true } },
    },
  });
  if (!share) throw Errors.notFound("分享不存在或已取消");
  if (share.expiresAt && share.expiresAt < new Date()) {
    throw new AppError("SHARE_EXPIRED", "分享链接已过期", 410);
  }
  if (share.maxDownloads && share.downloadCount >= share.maxDownloads) {
    throw new AppError("SHARE_EXHAUSTED", "分享下载次数已用完", 410);
  }
  if (share.fileId && (!share.file || share.file.deletedAt)) {
    throw Errors.notFound("分享的文件已被删除");
  }
  if (share.folderId && (!share.folder || share.folder.deletedAt)) {
    throw Errors.notFound("分享的文件夹已被删除");
  }
  return share;
}

export function shareSummary(share: Awaited<ReturnType<typeof getShareOrThrow>>) {
  return {
    token: share.token,
    kind: share.fileId ? ("file" as const) : ("folder" as const),
    fileId: share.fileId,
    name: share.file?.name ?? share.folder?.name ?? "",
    size: share.file?.size ?? null,
    mimeType: share.file?.mimeType ?? null,
    ownerName: share.owner.name,
    needPassword: Boolean(share.passwordHash),
    expiresAt: share.expiresAt,
    maxDownloads: share.maxDownloads,
    downloadCount: share.downloadCount,
  };
}

export async function verifySharePassword(share: Share, password: string): Promise<boolean> {
  if (!share.passwordHash) return true;
  return verifyPassword(password, share.passwordHash);
}

export async function assertShareAccess(share: Share, accessToken: string | null): Promise<void> {
  if (!share.passwordHash) return;
  if (!accessToken || !(await verifyShareAccess(accessToken, share.id))) {
    throw new AppError("SHARE_LOCKED", "请先输入正确的提取码", 401);
  }
}

/** 分享根目录的作用域由目录自身归属决定，不依赖分享创建者当前的空间成员关系。 */
export function sharedFolderScope(folder: {
  ownerId: string;
  spaceId: string | null;
}): AccessScope {
  return { userId: folder.ownerId, spaceId: folder.spaceId, role: "viewer" };
}

async function getSharedFolderRef(rootFolderId: string): Promise<{
  id: string;
  ownerId: string;
  spaceId: string | null;
}> {
  const folder = await prisma.folder.findFirst({
    where: { id: rootFolderId, deletedAt: null },
    select: { id: true, ownerId: true, spaceId: true },
  });
  if (!folder) throw Errors.notFound("分享的文件夹已被删除");
  return folder;
}

/** 判断文件/文件夹是否位于分享根目录子树内，按目标所属作用域校验。 */
export async function isWithinSharedFolder(
  root: { id: string; ownerId: string; spaceId: string | null },
  target: { fileId?: string; folderId?: string },
): Promise<boolean> {
  const scope = sharedFolderScope(root);
  let currentFolderId: string | null = null;

  if (target.fileId) {
    const file = await prisma.file.findFirst({
      where: { ...scopeWhere(scope), id: target.fileId, deletedAt: null },
      select: { folderId: true },
    });
    if (!file) return false;
    currentFolderId = file.folderId;
  } else if (target.folderId) {
    if (target.folderId === root.id) return true;
    currentFolderId = target.folderId;
  } else {
    return false;
  }

  const visited = new Set<string>();
  while (currentFolderId && !visited.has(currentFolderId) && visited.size < 64) {
    visited.add(currentFolderId);
    if (currentFolderId === root.id) return true;
    const folder: { parentId: string | null } | null = await prisma.folder.findFirst({
      where: { ...scopeWhere(scope), id: currentFolderId, deletedAt: null },
      select: { parentId: true },
    });
    currentFolderId = folder?.parentId ?? null;
  }

  return false;
}

export async function listSharedFolder(rootFolderId: string, relativeFolderId: string | null) {
  const root = await getSharedFolderRef(rootFolderId);
  // 兼容空字符串：未指定子目录时回落到分享根目录。
  const folderId = relativeFolderId ? relativeFolderId : rootFolderId;
  if (!(await isWithinSharedFolder(root, { folderId }))) {
    throw Errors.notFound("文件夹不存在");
  }

  const scope = sharedFolderScope(root);
  const [folders, files] = await Promise.all([
    prisma.folder.findMany({
      where: { ...scopeWhere(scope), parentId: folderId, deletedAt: null },
      orderBy: { name: "asc" },
    }),
    prisma.file.findMany({
      where: { ...scopeWhere(scope), folderId, deletedAt: null },
      orderBy: { name: "asc" },
    }),
  ]);

  return {
    folderId,
    items: [
      ...folders.map((folder) => ({
        kind: "folder" as const,
        id: folder.id,
        name: folder.name,
        size: null,
        mimeType: null,
      })),
      ...files.map((file) => ({
        kind: "file" as const,
        id: file.id,
        name: file.name,
        size: file.size,
        mimeType: file.mimeType,
      })),
    ],
  };
}

export async function getSharedFileForDownload(
  share: Share,
  requestedFileId: string | null,
) {
  if (share.fileId) {
    const file = await prisma.file.findFirst({
      where: { id: share.fileId, deletedAt: null },
      include: { blob: true },
    });
    if (!file) throw Errors.notFound("文件不存在");
    return file;
  }

  if (!share.folderId || !requestedFileId) throw Errors.invalid("请选择要下载的文件");
  const root = await getSharedFolderRef(share.folderId);
  if (!(await isWithinSharedFolder(root, { fileId: requestedFileId }))) {
    throw Errors.forbidden("该文件不在分享范围内");
  }

  const scope = sharedFolderScope(root);
  const file = await prisma.file.findFirst({
    where: { ...scopeWhere(scope), id: requestedFileId, deletedAt: null },
    include: { blob: true },
  });
  if (!file) throw Errors.notFound("文件不存在");
  return file;
}

export async function getSharedFolderScope(rootFolderId: string): Promise<AccessScope> {
  return sharedFolderScope(await getSharedFolderRef(rootFolderId));
}

export async function recordShareDownload(share: Share, fileId: string, fileName: string) {
  const updated = await prisma.$executeRaw`
    UPDATE "share"
    SET "downloadCount" = "downloadCount" + 1
    WHERE "id" = ${share.id}
      AND ("maxDownloads" IS NULL OR "downloadCount" < "maxDownloads")
  `;
  if (updated !== 1) {
    throw new AppError("SHARE_EXHAUSTED", "分享下载次数已用完", 410);
  }

  await audit({
    userId: share.ownerId,
    action: "share.download",
    resourceType: "share",
    resourceId: share.id,
    metadata: { fileId, fileName },
  });

  const folderArchive = fileName.endsWith(".zip");
  await createShareDownloadNotification(share.ownerId, fileName, folderArchive);
}