import { prisma } from "@/server/db/client";
import { audit } from "@/server/audit";
import { Errors } from "@/server/http/errors";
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

export async function listTrash(scope: AccessScope): Promise<{ items: TrashItem[] }> {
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
      select: { id: true, deletedAt: true },
    }),
  ]);

  const deletedFolders = new Set(
    allFolders.filter((folder) => folder.deletedAt !== null).map((folder) => folder.id),
  );

  const topFolders = folders.filter(
    (folder) => !folder.parentId || !deletedFolders.has(folder.parentId),
  );
  const topFiles = files.filter((file) => !file.folderId || !deletedFolders.has(file.folderId));

  const items: TrashItem[] = [
    ...topFolders.map((folder) => ({
      kind: "folder" as const,
      id: folder.id,
      name: folder.name,
      size: null,
      mimeType: null,
      deletedAt: (folder.deletedAt as Date).toISOString(),
      originalParentId: folder.trashedFromFolderId,
    })),
    ...topFiles.map((file) => ({
      kind: "file" as const,
      id: file.id,
      name: file.name,
      size: file.size,
      mimeType: file.mimeType,
      deletedAt: (file.deletedAt as Date).toISOString(),
      originalParentId: file.trashedFromFolderId,
    })),
  ].sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : -1));

  return { items };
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