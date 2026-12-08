import { prisma } from "@/server/db/client";
import { audit } from "@/server/audit";
import { Errors } from "@/server/http/errors";
import { getFolderOrThrow, scopeWhere, uniqueItemName } from "./files";
import { assertScopeWrite, type AccessScope } from "./spaces";

const MAX_COPY_DEPTH = 64;

type CopyableFile = {
  name: string;
  size: number;
  mimeType: string;
  sha256: string;
  blobId: string;
};

/**
 * 复制文件/文件夹到指定目录。
 * 只复制当前版本，不复制历史版本；Blob 引用 +1，不重复占用物理空间。
 */
export async function batchCopy(
  scope: AccessScope,
  fileIds: string[],
  folderIds: string[],
  targetFolderId: string | null,
) {
  assertScopeWrite(scope);
  if (targetFolderId) await getFolderOrThrow(scope, targetFolderId);

  let copied = 0;
  const failed: string[] = [];

  for (const fileId of fileIds) {
    try {
      await copyFile(scope, fileId, targetFolderId);
      copied += 1;
    } catch {
      failed.push(fileId);
    }
  }
  for (const folderId of folderIds) {
    try {
      await copyFolder(scope, folderId, targetFolderId);
      copied += 1;
    } catch {
      failed.push(folderId);
    }
  }

  return { copied, failed };
}

async function copyFile(scope: AccessScope, fileId: string, targetFolderId: string | null) {
  const file = await prisma.file.findFirst({
    where: { ...scopeWhere(scope), id: fileId, deletedAt: null },
    select: { name: true, size: true, mimeType: true, sha256: true, blobId: true },
  });
  if (!file) throw Errors.notFound("文件不存在");

  const name = await copyFileRecord(scope, file, targetFolderId);

  await audit({
    userId: scope.userId,
    action: "file.copy",
    resourceType: "file",
    resourceId: fileId,
    metadata: { name, targetFolderId, spaceId: scope.spaceId },
  });
}

async function copyFolder(
  scope: AccessScope,
  folderId: string,
  targetParentId: string | null,
) {
  const folder = await prisma.folder.findFirst({
    where: { ...scopeWhere(scope), id: folderId, deletedAt: null },
    select: { id: true, name: true },
  });
  if (!folder) throw Errors.notFound("文件夹不存在");

  const rootName = await uniqueItemName(scope, targetParentId, folder.name);
  const creator = await prisma.user.findUnique({
    where: { id: scope.userId },
    select: { name: true },
  });
  const creatorName = creator?.name ?? null;
  const root = await prisma.folder.create({
    data: {
      ownerId: scope.userId,
      creatorName,
      lastModifierName: creatorName,
      spaceId: scope.spaceId,
      name: rootName,
      parentId: targetParentId,
    },
  });

  let copiedFiles = 0;
  let copiedFolders = 0;
  let totalSize = 0;
  let frontier = [{ sourceId: folder.id, targetId: root.id, depth: 0 }];

  while (frontier.length > 0) {
    const next: typeof frontier = [];
    for (const node of frontier) {
      if (node.depth >= MAX_COPY_DEPTH) {
        throw Errors.invalid("文件夹层级过深，无法复制");
      }

      const [childFolders, childFiles] = await Promise.all([
        prisma.folder.findMany({
          where: { ...scopeWhere(scope), parentId: node.sourceId, deletedAt: null },
          select: { id: true, name: true },
        }),
        prisma.file.findMany({
          where: { ...scopeWhere(scope), folderId: node.sourceId, deletedAt: null },
          select: { name: true, size: true, mimeType: true, sha256: true, blobId: true },
        }),
      ]);

      for (const child of childFolders) {
        const name = await uniqueItemName(scope, node.targetId, child.name);
        const created = await prisma.folder.create({
          data: {
            ownerId: scope.userId,
            creatorName,
            lastModifierName: creatorName,
            spaceId: scope.spaceId,
            name,
            parentId: node.targetId,
          },
        });
        copiedFolders += 1;
        next.push({ sourceId: child.id, targetId: created.id, depth: node.depth + 1 });
      }

      for (const child of childFiles) {
        await copyFileRecord(scope, child, node.targetId);
        copiedFiles += 1;
        totalSize += child.size;
      }
    }
    frontier = next;
  }

  await audit({
    userId: scope.userId,
    action: "folder.copy",
    resourceType: "folder",
    resourceId: folder.id,
    metadata: {
      name: rootName,
      targetParentId,
      files: copiedFiles,
      folders: copiedFolders,
      size: totalSize,
      spaceId: scope.spaceId,
    },
  });
}

async function copyFileRecord(
  scope: AccessScope,
  file: CopyableFile,
  targetFolderId: string | null,
): Promise<string> {
  const name = await uniqueItemName(scope, targetFolderId, file.name);

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: scope.userId } });
    if (!user) throw Errors.notFound("用户不存在");
    if (user.status !== "active") throw Errors.forbidden("账号已被禁用");
    if (user.usedBytes + file.size > user.quotaBytes) {
      throw Errors.quota("存储空间不足，无法复制该文件");
    }

    await tx.blob.update({
      where: { id: file.blobId },
      data: { refCount: { increment: 1 } },
    });
    await tx.user.update({
      where: { id: user.id },
      data: { usedBytes: { increment: file.size } },
    });
    await tx.file.create({
      data: {
        ownerId: scope.userId,
        creatorName: user.name,
        lastModifierName: user.name,
        name,
        folderId: targetFolderId,
        spaceId: scope.spaceId,
        blobId: file.blobId,
        size: file.size,
        mimeType: file.mimeType,
        sha256: file.sha256,
      },
    });
  });

  return name;
}
