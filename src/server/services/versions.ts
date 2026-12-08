import { prisma } from "@/server/db/client";
import { audit } from "@/server/audit";
import type { Prisma } from "@/generated/prisma";
import { Errors } from "@/server/http/errors";
import { MAX_FILE_VERSIONS } from "@/server/config/retention";
import { releaseBlobReference } from "./blobs";
import { getAccessibleFile, getUserDisplayName } from "./files";
import { releaseStorageQuota, reserveStorageQuota, type StorageScope } from "./quota";

export type VersionView = {
  id: string | null;
  version: number;
  size: number;
  sha256: string;
  createdAt: string;
  isCurrent: boolean;
};

export async function listFileVersions(userId: string, fileId: string) {
  const file = await getAccessibleFile(userId, fileId, "read");
  const versions = await prisma.fileVersion.findMany({
    where: { fileId: file.id },
    orderBy: { version: "desc" },
  });

  const current: VersionView = {
    id: null,
    version: file.currentVersion,
    size: file.size,
    sha256: file.sha256,
    createdAt: file.updatedAt.toISOString(),
    isCurrent: true,
  };

  const history: VersionView[] = versions.map((version) => ({
    id: version.id,
    version: version.version,
    size: version.size,
    sha256: version.sha256,
    createdAt: version.createdAt.toISOString(),
    isCurrent: false,
  }));

  return { fileId: file.id, name: file.name, current, history, maxVersions: MAX_FILE_VERSIONS };
}

/** 超出保留上限时删除最旧版本，返回需要释放的 Blob ID。 */
export async function pruneFileVersions(
  tx: Prisma.TransactionClient,
  fileId: string,
  scope: StorageScope,
): Promise<string[]> {
  const excess = await tx.fileVersion.findMany({
    where: { fileId },
    orderBy: { version: "desc" },
    skip: MAX_FILE_VERSIONS,
    select: { id: true, blobId: true, size: true },
  });
  if (excess.length === 0) return [];

  await tx.fileVersion.deleteMany({ where: { id: { in: excess.map((item) => item.id) } } });
  await releaseStorageQuota(
    tx,
    scope,
    excess.reduce((total, item) => total + item.size, 0),
  );
  return excess.map((item) => item.blobId);
}

export async function getFileVersionForDownload(userId: string, fileId: string, versionId: string) {
  const file = await getAccessibleFile(userId, fileId, "read");
  const version = await prisma.fileVersion.findFirst({
    where: { id: versionId, fileId: file.id },
    include: { blob: true },
  });
  if (!version) throw Errors.notFound("版本不存在");
  return { file, version };
}

export async function deleteFileVersion(userId: string, fileId: string, versionId: string) {
  const file = await getAccessibleFile(userId, fileId, "write");
  const version = await prisma.fileVersion.findFirst({
    where: { id: versionId, fileId: file.id },
  });
  if (!version) throw Errors.notFound("版本不存在");

  await prisma.$transaction(async (tx) => {
    await tx.fileVersion.delete({ where: { id: version.id } });
    await releaseStorageQuota(tx, { userId: file.ownerId, spaceId: file.spaceId }, version.size);
  });
  await releaseBlobReference(version.blobId);

  await audit({
    userId,
    action: "file.version.delete",
    resourceType: "file",
    resourceId: file.id,
    metadata: {
      versionId: version.id,
      version: version.version,
      size: version.size,
    },
  });
}

/**
 * 上传新版本：先把当前内容写入 FileVersion，再将文件切换到新 Blob。
 * 个人空间或空间 editor 及以上可操作。
 */
export async function attachNewVersion(input: {
  ownerId: string;
  fileId: string;
  sha256: string;
  size: number;
  mimeType: string;
  storageKey: string;
}) {
  const accessible = await getAccessibleFile(input.ownerId, input.fileId, "write");

  const result = await prisma.$transaction(async (tx) => {
    const file = await tx.file.findFirst({
      where: { id: accessible.id, deletedAt: null },
    });
    if (!file) throw Errors.notFound("文件不存在");

    const user = await tx.user.findUnique({ where: { id: input.ownerId } });
    if (!user) throw Errors.notFound("用户不存在");
    if (user.status !== "active") throw Errors.forbidden("账号已被禁用");
    await reserveStorageQuota(tx, { userId: file.ownerId, spaceId: file.spaceId }, input.size);

    let blob = await tx.blob.findUnique({ where: { sha256: input.sha256 } });
    if (blob) {
      blob = await tx.blob.update({
        where: { id: blob.id },
        data: { refCount: { increment: 1 } },
      });
    } else {
      blob = await tx.blob.create({
        data: {
          sha256: input.sha256,
          size: input.size,
          storageKey: input.storageKey,
          refCount: 1,
        },
      });
    }

    await tx.fileVersion.create({
      data: {
        fileId: file.id,
        blobId: file.blobId,
        size: file.size,
        sha256: file.sha256,
        version: file.currentVersion,
      },
    });

    const updated = await tx.file.update({
      where: { id: file.id },
      data: {
        blobId: blob.id,
        size: input.size,
        sha256: input.sha256,
        mimeType: input.mimeType,
        currentVersion: { increment: 1 },
        lastModifierName: user.name,
      },
    });

    const prunedBlobIds = await pruneFileVersions(tx, file.id, {
      userId: file.ownerId,
      spaceId: file.spaceId,
    });

    return { file: updated, blob, prunedBlobIds };
  });

  for (const blobId of result.prunedBlobIds) {
    await releaseBlobReference(blobId);
  }

  return { file: result.file, blob: result.blob };
}

/** 回滚：当前内容写入 FileVersion，文件切换为目标版本 Blob。 */
export async function restoreFileVersion(userId: string, fileId: string, versionId: string) {
  const accessible = await getAccessibleFile(userId, fileId, "write");
  const modifierName = await getUserDisplayName(userId);

  const result = await prisma.$transaction(async (tx) => {
    const version = await tx.fileVersion.findFirst({
      where: { id: versionId, fileId: accessible.id },
    });
    if (!version) throw Errors.notFound("版本不存在");

    await tx.fileVersion.create({
      data: {
        fileId: accessible.id,
        blobId: accessible.blobId,
        size: accessible.size,
        sha256: accessible.sha256,
        version: accessible.currentVersion,
      },
    });

    await tx.blob.update({
      where: { id: version.blobId },
      data: { refCount: { increment: 1 } },
    });

    // 当前内容已转存为版本并继续占用配额，回滚内容按全量大小追加。
    await reserveStorageQuota(
      tx,
      { userId: accessible.ownerId, spaceId: accessible.spaceId },
      version.size,
    );

    const updatedFile = await tx.file.update({
      where: { id: accessible.id },
      data: {
        blobId: version.blobId,
        size: version.size,
        sha256: version.sha256,
        currentVersion: { increment: 1 },
        lastModifierName: modifierName,
      },
    });
    const prunedBlobIds = await pruneFileVersions(tx, accessible.id, {
      userId: accessible.ownerId,
      spaceId: accessible.spaceId,
    });
    return { file: updatedFile, prunedBlobIds };
  });

  for (const blobId of result.prunedBlobIds) {
    await releaseBlobReference(blobId);
  }

  await audit({
    userId,
    action: "file.version.restore",
    resourceType: "file",
    resourceId: fileId,
    metadata: { versionId, newVersion: result.file.currentVersion },
  });

  return result.file;
}
