import { createHash } from "node:crypto";
import { audit } from "@/server/audit";
import { prisma } from "@/server/db/client";
import { Errors } from "@/server/http/errors";
import { isEditableFile } from "@/lib/format";
import { readBlobBuffer, writeBlobBuffer } from "@/server/storage/local";
import { formatBytes, releaseBlobReference } from "./blobs";
import { getAccessibleFile, getUserDisplayName } from "./files";
import { reserveStorageQuota } from "./quota";
import { pruneFileVersions } from "./versions";

export const MAX_EDITABLE_BYTES = 5 * 1024 * 1024;
export const MAX_OFFICE_EDIT_BYTES = 200 * 1024 * 1024;

function assertEditable(file: { name: string; mimeType: string }): void {
  if (!isEditableFile(file.name, file.mimeType)) {
    throw Errors.invalid("该文件类型不支持在线编辑，请下载后使用专用编辑器打开");
  }
}

export async function getEditableFileContent(userId: string, fileId: string) {
  const file = await getAccessibleFile(userId, fileId, "read");
  assertEditable(file);

  if (file.size > MAX_EDITABLE_BYTES) {
    throw Errors.tooLarge(`在线编辑仅支持 ${formatBytes(MAX_EDITABLE_BYTES)} 以内的文本文件`);
  }

  const data = await readBlobBuffer(file.blob.storageKey);
  return {
    fileId: file.id,
    name: file.name,
    mimeType: file.mimeType,
    size: file.size,
    version: file.currentVersion,
    content: data.toString("utf8"),
    updatedAt: file.updatedAt,
  };
}

/**
 * 保存文件内容为新版本。文本编辑与 OnlyOffice 回写共用该流程。
 * expectedVersion 用于文本编辑的并发保护；OnlyOffice 回写允许在并发时保留双方版本。
 */
export async function saveFileBuffer(input: {
  userId: string;
  fileId: string;
  data: Buffer;
  expectedVersion?: number;
  requireEditable?: boolean;
  maxBytes: number;
  auditAction: string;
}) {
  const file = await getAccessibleFile(input.userId, input.fileId, "write");
  if (input.requireEditable) assertEditable(file);
  const modifierName = await getUserDisplayName(input.userId);

  if (input.data.length > input.maxBytes) {
    throw Errors.tooLarge(`文件内容超过 ${formatBytes(input.maxBytes)}，无法在线保存`);
  }

  if (input.expectedVersion !== undefined && file.currentVersion !== input.expectedVersion) {
    throw Errors.conflict("文件内容已在其他窗口更新，请刷新后重新编辑");
  }

  const sha256 = createHash("sha256").update(input.data).digest("hex");
  if (sha256 === file.sha256 && input.data.length === file.size) {
    return {
      fileId: file.id,
      version: file.currentVersion,
      size: file.size,
      sha256: file.sha256,
      unchanged: true,
    };
  }

  const existingBlob = await prisma.blob.findUnique({ where: { sha256 } });
  let storageKey = existingBlob?.storageKey ?? "";
  if (!existingBlob) {
    const written = await writeBlobBuffer(sha256, input.data);
    storageKey = written.storageKey;
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const latest = await tx.file.findFirst({
        where: { id: file.id, deletedAt: null },
      });
      if (!latest) throw Errors.notFound("文件不存在");
      if (input.expectedVersion !== undefined && latest.currentVersion !== input.expectedVersion) {
        throw Errors.conflict("文件内容已在其他窗口更新，请刷新后重新编辑");
      }

      if (!latest.spaceId) {
        const owner = await tx.user.findUnique({ where: { id: latest.ownerId } });
        if (!owner) throw Errors.notFound("文件所有者不存在");
        if (owner.status !== "active") throw Errors.forbidden("文件所有者账号已被禁用");
      }

      // 旧内容会保留为版本继续占用配额，因此新内容必须按全量大小计入。
      await reserveStorageQuota(
        tx,
        { userId: latest.ownerId, spaceId: latest.spaceId },
        input.data.length,
      );

      let blob = await tx.blob.findUnique({ where: { sha256 } });
      if (blob) {
        blob = await tx.blob.update({
          where: { id: blob.id },
          data: { refCount: { increment: 1 } },
        });
      } else {
        blob = await tx.blob.create({
          data: {
            sha256,
            size: input.data.length,
            storageKey,
            refCount: 1,
          },
        });
      }

      // 当前内容进入版本历史：引用从 File 转移到 FileVersion，计数保持不变。
      await tx.fileVersion.create({
        data: {
          fileId: latest.id,
          blobId: latest.blobId,
          size: latest.size,
          sha256: latest.sha256,
          version: latest.currentVersion,
        },
      });

      const next = await tx.file.update({
        where: { id: latest.id },
        data: {
          blobId: blob.id,
          size: input.data.length,
          sha256,
          currentVersion: { increment: 1 },
          lastModifierName: modifierName,
        },
      });

      const prunedBlobIds = await pruneFileVersions(tx, latest.id, {
        userId: latest.ownerId,
        spaceId: latest.spaceId,
      });
      return { file: next, prunedBlobIds };
    });

    for (const blobId of result.prunedBlobIds) {
      await releaseBlobReference(blobId);
    }
    const updated = result.file;

    await audit({
      userId: input.userId,
      action: input.auditAction,
      resourceType: "file",
      resourceId: updated.id,
      metadata: {
        version: updated.currentVersion,
        size: updated.size,
        previousSize: file.size,
      },
    });

    return {
      fileId: updated.id,
      version: updated.currentVersion,
      size: updated.size,
      sha256: updated.sha256,
      unchanged: false,
    };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      throw Errors.conflict("文件内容已在其他窗口更新，请刷新后重新编辑");
    }
    throw error;
  }
}

/** 将编辑后的文本保存为文件的新版本。 */
export async function saveFileContent(input: {
  userId: string;
  fileId: string;
  content: string;
  expectedVersion: number;
}) {
  if (input.content.includes("\0")) {
    throw Errors.invalid("内容包含二进制字符，无法作为文本保存");
  }

  return saveFileBuffer({
    userId: input.userId,
    fileId: input.fileId,
    data: Buffer.from(input.content, "utf8"),
    expectedVersion: input.expectedVersion,
    requireEditable: true,
    maxBytes: MAX_EDITABLE_BYTES,
    auditAction: "file.content.update",
  });
}
