import { prisma } from "@/server/db/client";
import { Errors } from "@/server/http/errors";
import { deleteBlobFile } from "@/server/storage/local";
import { createNotification } from "./notifications";

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value >= 100 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

export async function assertQuota(userId: string, additionalBytes: number): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw Errors.notFound("用户不存在");
  if (user.status !== "active") throw Errors.forbidden("账号已被禁用");
  if (user.usedBytes + additionalBytes > user.quotaBytes) {
    const remaining = Math.max(0, user.quotaBytes - user.usedBytes);
    throw Errors.quota(`存储空间不足：剩余 ${formatBytes(remaining)}，本次需要 ${formatBytes(additionalBytes)}`);
  }
}

/**
 * 为逻辑文件建立 Blob 引用：已存在则引用计数 +1（秒传），否则创建新 Blob。
 * 配额校验、引用计数与用量累加在同一事务内完成。
 */
export async function attachBlobToNewFile(input: {
  ownerId: string;
  name: string;
  folderId: string | null;
  spaceId?: string | null;
  sha256: string;
  size: number;
  mimeType: string;
  storageKey: string;
}) {
  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: input.ownerId } });
    if (!user) throw Errors.notFound("用户不存在");
    if (user.status !== "active") throw Errors.forbidden("账号已被禁用");
    if (user.usedBytes + input.size > user.quotaBytes) {
      const remaining = Math.max(0, user.quotaBytes - user.usedBytes);
      throw Errors.quota(`存储空间不足：剩余 ${formatBytes(remaining)}，本次需要 ${formatBytes(input.size)}`);
    }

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

    const file = await tx.file.create({
      data: {
        ownerId: input.ownerId,
        creatorName: user.name,
        lastModifierName: user.name,
        name: input.name,
        folderId: input.folderId,
        spaceId: input.spaceId ?? null,
        blobId: blob.id,
        size: input.size,
        mimeType: input.mimeType,
        sha256: input.sha256,
      },
    });

    await tx.user.update({
      where: { id: user.id },
      data: { usedBytes: { increment: input.size } },
    });

    return {
      file,
      blob,
      usageBefore: user.usedBytes,
      quotaBytes: user.quotaBytes,
    };
  });

  const usageAfter = result.usageBefore + input.size;
  const threshold = result.quotaBytes * 0.9;
  if (result.usageBefore < threshold && usageAfter >= threshold) {
    const percent = Math.min(100, Math.round((usageAfter / result.quotaBytes) * 100));
    await createNotification({
      userId: input.ownerId,
      type: "quota.warning",
      title: "存储空间即将用尽",
      body: `当前已使用 ${percent}%，剩余 ${formatBytes(
        Math.max(0, result.quotaBytes - usageAfter),
      )}，请及时清理或联系管理员扩容。`,
      link: "/settings",
    });
  }

  return result;
}

/** 释放一次 Blob 引用；引用归零时删除数据库记录并尽力清理物理文件。 */
export async function releaseBlobReference(blobId: string): Promise<void> {
  const storageKey = await prisma.$transaction(async (tx) => {
    const blob = await tx.blob.findUnique({ where: { id: blobId } });
    if (!blob) return null;
    if (blob.refCount <= 1) {
      await tx.blob.delete({ where: { id: blob.id } });
      return blob.storageKey;
    }
    await tx.blob.update({
      where: { id: blob.id },
      data: { refCount: { decrement: 1 } },
    });
    return null;
  });

  if (storageKey) {
    try {
      await deleteBlobFile(storageKey);
    } catch (error) {
      // 物理文件清理失败不阻断业务，但必须记录以便运维清理孤儿文件。
      console.error(`[storage] 清理物理文件失败：${storageKey}`, error);
    }
  }
}

export async function decrementUserUsage(userId: string, bytes: number): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { usedBytes: { decrement: bytes } },
  });
}