import { prisma } from "@/server/db/client";
import { audit } from "@/server/audit";
import { Errors } from "@/server/http/errors";
import { TRASH_RETENTION_DAYS } from "@/server/config/retention";
import { releaseBlobReference } from "./blobs";
import { releaseUserQuota } from "./quota";
import { uniqueItemName } from "./files";
import {
  assertScopeWrite,
  getSpaceRole,
  isSpaceWriteRole,
  type AccessScope,
} from "./spaces";

export type TrashItem = {
  kind: "folder" | "file";
  id: string;
  name: string;
  size: number | null;
  mimeType: string | null;
  deletedAt: string;
  originalParentId: string | null;
  originalPath: string;
  purgeAt: string;
};

function scopeWhere(scope: AccessScope): { ownerId?: string; spaceId?: string | null } {
  return scope.spaceId
    ? { spaceId: scope.spaceId }
    : { ownerId: scope.userId, spaceId: null };
}

async function resolveResourceScope(
  userId: string,
  resource: { ownerId: string; spaceId: string | null },
): Promise<AccessScope> {
  if (!resource.spaceId) {
    if (resource.ownerId !== userId) throw Errors.notFound("资源不存在");
    return { userId, spaceId: null, role: "owner" };
  }

  const role = await getSpaceRole(userId, resource.spaceId);
  if (!role) throw Errors.forbidden("没有该空间的访问权限");
  return { userId, spaceId: resource.spaceId, role };
}

function assertWrite(scope: AccessScope): void {
  if (!isSpaceWriteRole(scope.role)) {
    throw Errors.forbidden("当前角色为只读，无法执行该操作");
  }
}

/** 清理超过保留期的回收站内容；只由拥有写权限的作用域触发。 */
async function purgeExpiredTrash(scope: AccessScope): Promise<void> {
  if (!isSpaceWriteRole(scope.role)) return;
  const cutoff = new Date(Date.now() - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const [folders, files] = await Promise.all([
    prisma.folder.findMany({
      where: { ...scopeWhere(scope), deletedAt: { lt: cutoff } },
      select: { id: true, parentId: true },
    }),
    prisma.file.findMany({
      where: { ...scopeWhere(scope), deletedAt: { lt: cutoff } },
      select: { id: true, folderId: true },
    }),
  ]);
  if (folders.length === 0 && files.length === 0) return;

  const expiredFolderIds = new Set(folders.map((folder) => folder.id));
  for (const folder of folders) {
    if (folder.parentId && expiredFolderIds.has(folder.parentId)) continue;
    try {
      await purgeFolder(scope.userId, folder.id);
    } catch (error) {
      console.error(`[trash] 自动清理过期文件夹失败：${folder.id}`, error);
    }
  }
  for (const file of files) {
    if (file.folderId && expiredFolderIds.has(file.folderId)) continue;
    try {
      await purgeFile(scope.userId, file.id);
    } catch (error) {
      console.error(`[trash] 自动清理过期文件失败：${file.id}`, error);
    }
  }
}

export async function listTrash(
  scope: AccessScope,
  options?: { page?: number; pageSize?: number },
): Promise<{
  items: TrashItem[];
  total: number;
  page: number;
  pageSize: number;
  retentionDays: number;
}> {
  await purgeExpiredTrash(scope);

  const page = Math.max(1, Math.floor(options?.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(options?.pageSize ?? 20)));

  const [folders, files, allFolders] = await Promise.all([
    prisma.folder.findMany({
      where: { ...scopeWhere(scope), deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
    }),
    prisma.file.findMany({
      where: { ...scopeWhere(scope), deletedAt: { not: null } },
      orderBy: { deletedAt: "desc" },
    }),
    prisma.folder.findMany({
      where: scopeWhere(scope),
      select: { id: true, name: true, parentId: true, deletedAt: true },
    }),
  ]);

  const deletedFolders = new Set(
    allFolders.filter((folder) => folder.deletedAt !== null).map((folder) => folder.id),
  );
  const folderMap = new Map(allFolders.map((folder) => [folder.id, folder]));

  const buildOriginalPath = (parentId: string | null): string => {
    if (!parentId) return "根目录";
    const names: string[] = [];
    const visited = new Set<string>();
    let current: string | null = parentId;
    while (current && !visited.has(current) && visited.size < 64) {
      visited.add(current);
      const folder = folderMap.get(current);
      if (!folder || folder.deletedAt) return "根目录";
      names.unshift(folder.name);
      current = folder.parentId;
    }
    return names.length > 0 ? names.join(" / ") : "根目录";
  };

  const topFolders = folders.filter(
    (folder) => !folder.parentId || !deletedFolders.has(folder.parentId),
  );
  const topFiles = files.filter((file) => !file.folderId || !deletedFolders.has(file.folderId));

  const allItems: TrashItem[] = [
    ...topFolders.map((folder) => ({
      kind: "folder" as const,
      id: folder.id,
      name: folder.name,
      size: null,
      mimeType: null,
      deletedAt: (folder.deletedAt as Date).toISOString(),
      originalParentId: folder.trashedFromFolderId,
      originalPath: buildOriginalPath(folder.trashedFromFolderId),
      purgeAt: new Date(
        (folder.deletedAt as Date).getTime() + TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString(),
    })),
    ...topFiles.map((file) => ({
      kind: "file" as const,
      id: file.id,
      name: file.name,
      size: file.size,
      mimeType: file.mimeType,
      deletedAt: (file.deletedAt as Date).toISOString(),
      originalParentId: file.trashedFromFolderId,
      originalPath: buildOriginalPath(file.trashedFromFolderId),
      purgeAt: new Date(
        (file.deletedAt as Date).getTime() + TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString(),
    })),
  ].sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : -1));

  const total = allItems.length;
  const offset = (page - 1) * pageSize;
  return {
    items: allItems.slice(offset, offset + pageSize),
    total,
    page,
    pageSize,
    retentionDays: TRASH_RETENTION_DAYS,
  };
}

async function resolveRestoreParent(
  scope: AccessScope,
  parentId: string | null,
): Promise<string | null> {
  if (!parentId) return null;
  const parent = await prisma.folder.findFirst({
    where: { id: parentId, deletedAt: null, ...scopeWhere(scope) },
    select: { id: true },
  });
  return parent?.id ?? null;
}

export async function restoreFile(userId: string, fileId: string) {
  const file = await prisma.file.findFirst({
    where: { id: fileId, deletedAt: { not: null } },
  });
  if (!file) throw Errors.notFound("文件不在回收站中");

  const scope = await resolveResourceScope(userId, file);
  assertWrite(scope);

  const targetFolderId = await resolveRestoreParent(scope, file.trashedFromFolderId);
  const name = await uniqueItemName(scope, targetFolderId, file.name, file.id);

  await prisma.file.update({
    where: { id: file.id },
    data: { deletedAt: null, trashedFromFolderId: null, folderId: targetFolderId, name },
  });

  await audit({
    userId,
    action: "trash.restore",
    resourceType: "file",
    resourceId: file.id,
    metadata: { name, targetFolderId, spaceId: scope.spaceId },
  });
}

export async function restoreFolder(userId: string, folderId: string) {
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, deletedAt: { not: null } },
  });
  if (!folder) throw Errors.notFound("文件夹不在回收站中");

  const scope = await resolveResourceScope(userId, folder);
  assertWrite(scope);

  const targetParentId = await resolveRestoreParent(scope, folder.trashedFromFolderId);
  const name = await uniqueItemName(scope, targetParentId, folder.name, folder.id);

  const subtreeFolderIds = [folder.id];
  const subtreeFileIds: string[] = [];
  let frontier = [folder.id];
  let depth = 0;

  while (frontier.length > 0 && depth < 64) {
    const children = await prisma.folder.findMany({
      where: {
        ...scopeWhere(scope),
        parentId: { in: frontier },
        deletedAt: { not: null },
      },
      select: { id: true },
    });
    subtreeFolderIds.push(...children.map((child) => child.id));

    const files = await prisma.file.findMany({
      where: {
        ...scopeWhere(scope),
        folderId: { in: frontier },
        deletedAt: { not: null },
      },
      select: { id: true },
    });
    subtreeFileIds.push(...files.map((file) => file.id));

    frontier = children.map((child) => child.id);
    depth += 1;
  }

  await prisma.$transaction([
    prisma.folder.update({
      where: { id: folder.id },
      data: {
        deletedAt: null,
        trashedFromFolderId: null,
        parentId: targetParentId,
        name,
      },
    }),
    prisma.folder.updateMany({
      where: { id: { in: subtreeFolderIds.slice(1) } },
      data: { deletedAt: null, trashedFromFolderId: null },
    }),
    prisma.file.updateMany({
      where: { id: { in: subtreeFileIds } },
      data: { deletedAt: null, trashedFromFolderId: null },
    }),
  ]);

  await audit({
    userId,
    action: "trash.restore",
    resourceType: "folder",
    resourceId: folder.id,
    metadata: {
      name,
      targetParentId,
      folders: subtreeFolderIds.length,
      files: subtreeFileIds.length,
      spaceId: scope.spaceId,
    },
  });
}

export async function purgeFile(userId: string, fileId: string) {
  const file = await prisma.file.findFirst({
    where: { id: fileId, deletedAt: { not: null } },
  });
  if (!file) throw Errors.notFound("文件不在回收站中");

  const scope = await resolveResourceScope(userId, file);
  assertWrite(scope);

  const versions = await prisma.fileVersion.findMany({
    where: { fileId: file.id },
    select: { blobId: true, size: true },
  });
  const versionSize = versions.reduce((sum, version) => sum + version.size, 0);
  const totalSize = file.size + versionSize;

  await prisma.$transaction(async (tx) => {
    await tx.file.delete({ where: { id: file.id } });
    await releaseUserQuota(tx, file.ownerId, totalSize);
  });

  await releaseBlobReference(file.blobId);
  for (const version of versions) {
    await releaseBlobReference(version.blobId);
  }

  await audit({
    userId,
    action: "trash.purge",
    resourceType: "file",
    resourceId: file.id,
    metadata: { name: file.name, size: totalSize, versions: versions.length, spaceId: scope.spaceId },
  });
}

export async function purgeFolder(userId: string, folderId: string) {
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, deletedAt: { not: null } },
  });
  if (!folder) throw Errors.notFound("文件夹不在回收站中");

  const scope = await resolveResourceScope(userId, folder);
  assertWrite(scope);

  const folderIds = [folder.id];
  let frontier = [folder.id];
  let depth = 0;
  while (frontier.length > 0 && depth < 64) {
    const children = await prisma.folder.findMany({
      where: { ...scopeWhere(scope), parentId: { in: frontier } },
      select: { id: true },
    });
    folderIds.push(...children.map((child) => child.id));
    frontier = children.map((child) => child.id);
    depth += 1;
  }

  const files = await prisma.file.findMany({
    where: { ...scopeWhere(scope), folderId: { in: folderIds } },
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
    const size =
      file.size + file.versions.reduce((inner, version) => inner + version.size, 0);
    usageByOwner.set(file.ownerId, (usageByOwner.get(file.ownerId) ?? 0) + size);
  }
  const totalSize = [...usageByOwner.values()].reduce((sum, size) => sum + size, 0);

  await prisma.$transaction(async (tx) => {
    for (const [ownerId, size] of usageByOwner) {
      await releaseUserQuota(tx, ownerId, size);
    }
    await tx.folder.delete({ where: { id: folder.id } });
  });

  for (const file of files) {
    await releaseBlobReference(file.blobId);
    for (const version of file.versions) {
      await releaseBlobReference(version.blobId);
    }
  }

  await audit({
    userId,
    action: "trash.purge",
    resourceType: "folder",
    resourceId: folder.id,
    metadata: {
      name: folder.name,
      folders: folderIds.length,
      files: files.length,
      size: totalSize,
      spaceId: scope.spaceId,
    },
  });
}

export type TrashBatchItem = { type: "file" | "folder"; id: string };

/** 批量恢复或永久删除，逐项复用单条操作的权限与配额规则。 */
export async function batchTrashAction(
  userId: string,
  action: "restore" | "purge",
  items: TrashBatchItem[],
) {
  let done = 0;
  const failed: Array<TrashBatchItem & { message: string }> = [];

  for (const item of items) {
    try {
      if (action === "restore") {
        if (item.type === "file") await restoreFile(userId, item.id);
        else await restoreFolder(userId, item.id);
      } else if (item.type === "file") {
        await purgeFile(userId, item.id);
      } else {
        await purgeFolder(userId, item.id);
      }
      done += 1;
    } catch (error) {
      failed.push({
        ...item,
        message: error instanceof Error ? error.message : "操作失败",
      });
    }
  }

  return { done, failed };
}

export async function emptyTrash(scope: AccessScope) {  assertScopeWrite(scope);

  const [deletedFiles, deletedFolders] = await Promise.all([
    prisma.file.findMany({
      where: { ...scopeWhere(scope), deletedAt: { not: null } },
      select: {
        id: true,
        ownerId: true,
        size: true,
        blobId: true,
        versions: { select: { blobId: true, size: true } },
      },
    }),
    prisma.folder.findMany({
      where: { ...scopeWhere(scope), deletedAt: { not: null } },
      select: { id: true },
    }),
  ]);

  const usageByOwner = new Map<string, number>();
  for (const file of deletedFiles) {
    const size =
      file.size + file.versions.reduce((inner, version) => inner + version.size, 0);
    usageByOwner.set(file.ownerId, (usageByOwner.get(file.ownerId) ?? 0) + size);
  }
  const totalSize = [...usageByOwner.values()].reduce((sum, size) => sum + size, 0);
  const blobIds = deletedFiles.flatMap((file) => [
    file.blobId,
    ...file.versions.map((version) => version.blobId),
  ]);

  await prisma.$transaction(async (tx) => {
    for (const [ownerId, size] of usageByOwner) {
      await releaseUserQuota(tx, ownerId, size);
    }
    await tx.file.deleteMany({
      where: { ...scopeWhere(scope), deletedAt: { not: null } },
    });
    await tx.folder.deleteMany({
      where: { ...scopeWhere(scope), deletedAt: { not: null } },
    });
  });

  for (const blobId of blobIds) {
    await releaseBlobReference(blobId);
  }

  await audit({
    userId: scope.userId,
    action: "trash.empty",
    resourceType: "trash",
    metadata: {
      files: deletedFiles.length,
      folders: deletedFolders.length,
      size: totalSize,
      spaceId: scope.spaceId,
    },
  });
}