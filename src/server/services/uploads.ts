import { prisma } from "@/server/db/client";
import { audit } from "@/server/audit";
import { Errors } from "@/server/http/errors";
import {
  assembleChunks,
  cleanupUpload,
  deleteBlobFile,
  writeChunk,
} from "@/server/storage/local";
import { attachBlobToNewFile, assertQuota, formatBytes } from "./blobs";
import { getFileOrThrow, getFolderOrThrow, normalizeName, uniqueItemName } from "./files";
import { assertScopeWrite, resolveScope, type AccessScope } from "./spaces";
import { attachNewVersion } from "./versions";
import { MAX_UPLOAD_BYTES } from "@/server/config/upload-limit";

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const EXPIRED_CLEANUP_LIMIT = 200;

/** 秒传只允许认领自己已有引用的内容，避免凭已知 SHA-256 跨权限获取他人文件。 */
async function userHasBlobReference(userId: string, blobId: string): Promise<boolean> {
  const [file, version] = await Promise.all([
    prisma.file.findFirst({
      where: { ownerId: userId, blobId },
      select: { id: true },
    }),
    prisma.fileVersion.findFirst({
      where: { blobId, file: { ownerId: userId } },
      select: { id: true },
    }),
  ]);
  return Boolean(file || version);
}

/**
 * 惰性清理上传会话：
 * - 过期 uploading 会话先删除数据库行，再清理对应的临时分片目录；
 * - 已结束会话只保留一天，之后删除行，避免表无限增长。
 */
async function cleanupExpiredUploadSessions(): Promise<void> {
  const now = new Date();
  const expired = await prisma.uploadSession.findMany({
    where: { status: "uploading", expiresAt: { lt: now } },
    select: { id: true },
    take: EXPIRED_CLEANUP_LIMIT,
  });

  for (const session of expired) {
    const deleted = await prisma.uploadSession.deleteMany({
      where: { id: session.id, status: "uploading", expiresAt: { lt: now } },
    });
    if (deleted.count === 1) {
      try {
        await cleanupUpload(session.id);
      } catch (error) {
        console.error(`[storage] 清理过期上传临时目录失败：${session.id}`, error);
      }
    }
  }

  await prisma.uploadSession.deleteMany({
    where: {
      status: { in: ["completed", "aborted"] },
      updatedAt: { lt: new Date(now.getTime() - SESSION_TTL_MS) },
    },
  });
}

export type InitUploadInput = {
  name: string;
  size: number;
  mimeType: string;
  sha256: string;
  chunkSize: number;
  folderId?: string | null;
  replaceFileId?: string | null;
};

export async function initUpload(scope: AccessScope, input: InitUploadInput) {
  assertScopeWrite(scope);

  if (input.size > MAX_UPLOAD_BYTES) {
    throw Errors.tooLarge(`单个文件不能超过 ${formatBytes(MAX_UPLOAD_BYTES)}`);
  }
  const folderId = input.folderId ?? null;
  if (folderId) await getFolderOrThrow(scope, folderId);
  const replaceFileId = input.replaceFileId ?? null;
  const replaceFile = replaceFileId ? await getFileOrThrow(scope, replaceFileId) : null;

  const name = normalizeName(input.name);
  // 新版本沿用文件所有者配额，与版本删除/回滚的记账口径保持一致。
  await assertQuota(replaceFile?.ownerId ?? scope.userId, input.size);

  // 秒传：仅当用户已引用过该物理内容时直接建立逻辑文件；否则仍须上传校验。
  const existingBlob = await prisma.blob.findUnique({ where: { sha256: input.sha256 } });
  if (existingBlob && (await userHasBlobReference(scope.userId, existingBlob.id))) {
    if (replaceFileId) {
      const { file } = await attachNewVersion({
        ownerId: scope.userId,
        fileId: replaceFileId,
        sha256: input.sha256,
        size: existingBlob.size,
        mimeType: input.mimeType,
        storageKey: existingBlob.storageKey,
      });

      await audit({
        userId: scope.userId,
        action: "file.version.create",
        resourceType: "file",
        resourceId: file.id,
        metadata: { version: file.currentVersion, size: existingBlob.size, instant: true },
      });

      return {
        instant: true as const,
        fileId: file.id,
        name: file.name,
        chunkSize: input.chunkSize,
        receivedChunks: [] as number[],
        totalChunks: 0,
      };
    }

    const finalName = await uniqueItemName(scope, folderId, name);
    const { file } = await attachBlobToNewFile({
      ownerId: scope.userId,
      name: finalName,
      folderId,
      spaceId: scope.spaceId,
      sha256: input.sha256,
      size: existingBlob.size,
      mimeType: input.mimeType,
      storageKey: existingBlob.storageKey,
    });

    await audit({
      userId: scope.userId,
      action: "file.upload",
      resourceType: "file",
      resourceId: file.id,
      metadata: { name: finalName, size: existingBlob.size, instant: true },
    });

    return {
      instant: true as const,
      fileId: file.id,
      name: finalName,
      chunkSize: input.chunkSize,
      receivedChunks: [] as number[],
      totalChunks: 0,
    };
  }

  // 惰性清理过期会话与临时目录，避免磁盘和表长期堆积。
  await cleanupExpiredUploadSessions();

  const reusable = await prisma.uploadSession.findFirst({
      where: {
      ownerId: scope.userId,
      spaceId: scope.spaceId,
      sha256: input.sha256,
      fileSize: input.size,
      chunkSize: input.chunkSize,
      status: "uploading",
    },
    orderBy: { updatedAt: "desc" },
  });

  if (reusable) {
    const updated = await prisma.uploadSession.update({
      where: { id: reusable.id },
      data: {
        fileName: name,
        mimeType: input.mimeType,
        folderId,
        replaceFileId,
        spaceId: scope.spaceId,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
    });
    return {
      instant: false as const,
      uploadId: updated.id,
      name: updated.fileName,
      chunkSize: updated.chunkSize,
      receivedChunks: JSON.parse(updated.receivedChunks) as number[],
      totalChunks: updated.totalChunks,
    };
  }

  const totalChunks = Math.ceil(input.size / input.chunkSize);
  const session = await prisma.uploadSession.create({
    data: {
      ownerId: scope.userId,
      fileName: name,
      fileSize: input.size,
      mimeType: input.mimeType,
      sha256: input.sha256,
      chunkSize: input.chunkSize,
      totalChunks,
      folderId,
      replaceFileId,
      spaceId: scope.spaceId,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });

  return {
    instant: false as const,
    uploadId: session.id,
    name: session.fileName,
    chunkSize: session.chunkSize,
    receivedChunks: [] as number[],
    totalChunks: session.totalChunks,
  };
}

export async function getUploadSession(userId: string, uploadId: string) {
  const session = await prisma.uploadSession.findFirst({
    where: { id: uploadId, ownerId: userId },
  });
  if (!session) throw Errors.notFound("上传会话不存在");
  return {
    uploadId: session.id,
    fileName: session.fileName,
    fileSize: session.fileSize,
    chunkSize: session.chunkSize,
    totalChunks: session.totalChunks,
    receivedChunks: JSON.parse(session.receivedChunks) as number[],
    status: session.status,
  };
}

export async function receiveChunk(
  userId: string,
  uploadId: string,
  index: number,
  data: Buffer,
) {
  const session = await prisma.uploadSession.findFirst({
    where: { id: uploadId, ownerId: userId, status: "uploading" },
  });
  if (!session) throw Errors.notFound("上传会话不存在或已完成");
  if (!Number.isInteger(index) || index < 0 || index >= session.totalChunks) {
    throw Errors.invalid("分片序号越界");
  }

  const expectedSize =
    index === session.totalChunks - 1
      ? session.fileSize - session.chunkSize * (session.totalChunks - 1)
      : session.chunkSize;
  if (data.length !== expectedSize) {
    throw Errors.invalid(`分片大小不正确：期望 ${expectedSize} 字节，实际 ${data.length} 字节`);
  }

  await writeChunk(uploadId, index, data);

  // 并发分片会同时读到同一份 receivedChunks，直接覆盖会丢失其他分片记录。
  // 使用乐观锁基于最新值重试，确保每个已写入的分片都被计入。
  let receivedCount = 0;
  let recorded = false;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const current = await prisma.uploadSession.findUnique({
      where: { id: uploadId },
      select: { receivedChunks: true, status: true },
    });
    if (!current || current.status !== "uploading") {
      throw Errors.notFound("上传会话不存在或已完成");
    }

    const received = new Set(JSON.parse(current.receivedChunks) as number[]);
    if (received.has(index)) {
      receivedCount = received.size;
      recorded = true;
      break;
    }

    received.add(index);
    const next = JSON.stringify([...received].sort((a, b) => a - b));
    const updated = await prisma.uploadSession.updateMany({
      where: { id: uploadId, receivedChunks: current.receivedChunks },
      data: {
        receivedChunks: next,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
    });
    if (updated.count > 0) {
      receivedCount = received.size;
      recorded = true;
      break;
    }
  }

  if (!recorded) {
    throw Errors.conflict("分片记录冲突，请重试");
  }

  return { received: receivedCount, total: session.totalChunks };
}

export async function completeUpload(userId: string, uploadId: string) {
  const session = await prisma.uploadSession.findFirst({
    where: { id: uploadId, ownerId: userId, status: "uploading" },
  });
  if (!session) throw Errors.notFound("上传会话不存在或已完成");

  const scope = await resolveScope(userId, session.spaceId);
  assertScopeWrite(scope);

  const received = JSON.parse(session.receivedChunks) as number[];
  if (received.length !== session.totalChunks) {
    throw Errors.invalid(`分片尚未传完：${received.length}/${session.totalChunks}`);
  }

  await assertQuota(userId, session.fileSize);

  const { storageKey, size } = await assembleChunks(
    uploadId,
    session.totalChunks,
    session.sha256,
  );
  if (size !== session.fileSize) {
    throw Errors.invalid("文件大小校验失败，请重新上传");
  }

  try {
    if (session.replaceFileId) {
      const { file } = await attachNewVersion({
        ownerId: userId,
        fileId: session.replaceFileId,
        sha256: session.sha256,
        size: session.fileSize,
        mimeType: session.mimeType,
        storageKey,
      });

      await prisma.uploadSession.update({
        where: { id: session.id },
        data: { status: "completed" },
      });
      await cleanupUpload(uploadId);

      await audit({
        userId,
        action: "file.version.create",
        resourceType: "file",
        resourceId: file.id,
        metadata: { version: file.currentVersion, size: session.fileSize, instant: false },
      });

      return { fileId: file.id, name: file.name };
    }

    const folderId = session.folderId;
    if (folderId) await getFolderOrThrow(scope, folderId);

    const finalName = await uniqueItemName(scope, folderId, session.fileName);
    const { file } = await attachBlobToNewFile({
      ownerId: userId,
      name: finalName,
      folderId,
      spaceId: scope.spaceId,
      sha256: session.sha256,
      size: session.fileSize,
      mimeType: session.mimeType,
      storageKey,
    });

    await prisma.uploadSession.update({
      where: { id: session.id },
      data: { status: "completed" },
    });
    await cleanupUpload(uploadId);

    await audit({
      userId,
      action: "file.upload",
      resourceType: "file",
      resourceId: file.id,
      metadata: { name: finalName, size: session.fileSize, instant: false },
    });

    return { fileId: file.id, name: finalName };
  } catch (error) {
    // 落库失败时清理本次合并出的物理文件（若该哈希尚无其他引用）。
    const referenced = await prisma.blob.findUnique({ where: { sha256: session.sha256 } });
    if (!referenced) {
      try {
        await deleteBlobFile(storageKey);
      } catch (cleanupError) {
        console.error("[storage] 清理合并文件失败", cleanupError);
      }
    }
    throw error;
  }
}

export async function abortUpload(userId: string, uploadId: string): Promise<void> {
  const session = await prisma.uploadSession.findFirst({
    where: { id: uploadId, ownerId: userId },
  });
  if (!session) throw Errors.notFound("上传会话不存在");

  await prisma.uploadSession.update({
    where: { id: uploadId },
    data: { status: "aborted" },
  });
  await cleanupUpload(uploadId);
}