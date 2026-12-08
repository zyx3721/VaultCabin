import type { Prisma } from "@/generated/prisma";
import { prisma } from "@/server/db/client";
import { formatBytes } from "@/lib/format";
import { Errors } from "@/server/http/errors";

export type QuotaTransaction = Prisma.TransactionClient;
export type StorageScope = { userId: string; spaceId: string | null };

/** 个人空间按用户配额，团队空间按空间配额，避免成员个人用量绑定共享文件。 */
export async function reserveStorageQuota(
  tx: QuotaTransaction,
  scope: StorageScope,
  bytes: number,
): Promise<void> {
  if (!Number.isFinite(bytes) || bytes <= 0) return;
  if (!scope.spaceId) {
    await reserveUserQuota(tx, scope.userId, bytes);
    return;
  }
  await reserveSpaceQuota(tx, scope.spaceId, bytes);
}

export async function releaseStorageQuota(
  tx: QuotaTransaction,
  scope: StorageScope,
  bytes: number,
): Promise<void> {
  if (!Number.isFinite(bytes) || bytes <= 0) return;
  if (!scope.spaceId) {
    await releaseUserQuota(tx, scope.userId, bytes);
    return;
  }
  await releaseSpaceQuota(tx, scope.spaceId, bytes);
}

/** 上传/复制前的预检查；最终仍由原子预留保证并发安全。 */
export async function assertStorageQuota(
  scope: StorageScope,
  additionalBytes: number,
): Promise<void> {
  if (!Number.isFinite(additionalBytes) || additionalBytes <= 0) return;
  if (scope.spaceId) {
    const space = await prisma.space.findUnique({
      where: { id: scope.spaceId },
      select: { usedBytes: true, quotaBytes: true },
    });
    if (!space) throw Errors.notFound("团队空间不存在");
    if (space.usedBytes + additionalBytes > space.quotaBytes) {
      const remaining = Math.max(0, space.quotaBytes - space.usedBytes);
      throw Errors.quota(
        `团队空间存储空间不足：剩余 ${formatBytes(remaining)}，本次需要 ${formatBytes(additionalBytes)}`,
      );
    }
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: scope.userId } });
  if (!user) throw Errors.notFound("用户不存在");
  if (user.status !== "active") throw Errors.forbidden("账号已被禁用");
  if (user.usedBytes + additionalBytes > user.quotaBytes) {
    const remaining = Math.max(0, user.quotaBytes - user.usedBytes);
    throw Errors.quota(
      `存储空间不足：剩余 ${formatBytes(remaining)}，本次需要 ${formatBytes(additionalBytes)}`,
    );
  }
}

async function reserveSpaceQuota(
  tx: QuotaTransaction,
  spaceId: string,
  bytes: number,
): Promise<void> {
  const amount = Math.ceil(bytes);
  const updated = await tx.$executeRaw`
    UPDATE "space"
    SET "usedBytes" = "usedBytes" + CAST(${amount} AS double precision)
    WHERE "id" = ${spaceId}
      AND "usedBytes" + CAST(${amount} AS double precision) <= "quotaBytes"
  `;
  if (updated === 1) return;

  const space = await tx.space.findUnique({
    where: { id: spaceId },
    select: { usedBytes: true, quotaBytes: true },
  });
  if (!space) throw Errors.notFound("团队空间不存在");

  const remaining = Math.max(0, space.quotaBytes - space.usedBytes);
  throw Errors.quota(
    `团队空间存储空间不足：剩余 ${formatBytes(remaining)}，本次需要 ${formatBytes(amount)}`,
  );
}

async function releaseSpaceQuota(
  tx: QuotaTransaction,
  spaceId: string,
  bytes: number,
): Promise<void> {
  const amount = Math.ceil(bytes);
  await tx.$executeRaw`
    UPDATE "space"
    SET "usedBytes" = GREATEST(0, "usedBytes" - CAST(${amount} AS double precision))
    WHERE "id" = ${spaceId}
  `;
}

/**
 * 在事务内原子占用用户配额：条件更新保证并发请求不会同时通过同一个剩余额度。
 * 失败时在事务内读取用户状态，返回与旧实现一致的错误语义。
 */
export async function reserveUserQuota(
  tx: QuotaTransaction,
  userId: string,
  bytes: number,
): Promise<void> {
  if (!Number.isFinite(bytes) || bytes <= 0) return;
  const amount = Math.ceil(bytes);

  const updated = await tx.$executeRaw`
    UPDATE "users"
    SET "usedBytes" = "usedBytes" + CAST(${amount} AS double precision)
    WHERE "id" = ${userId}
      AND "status" = 'active'
      AND "usedBytes" + CAST(${amount} AS double precision) <= "quotaBytes"
  `;
  if (updated === 1) return;

  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { status: true, usedBytes: true, quotaBytes: true },
  });
  if (!user) throw Errors.notFound("用户不存在");
  if (user.status !== "active") throw Errors.forbidden("账号已被禁用");

  const remaining = Math.max(0, user.quotaBytes - user.usedBytes);
  throw Errors.quota(
    `存储空间不足：剩余 ${formatBytes(remaining)}，本次需要 ${formatBytes(amount)}`,
  );
}

/** 在事务内原子释放配额，结果不会低于 0；用户已不存在时静默跳过。 */
export async function releaseUserQuota(
  tx: QuotaTransaction,
  userId: string,
  bytes: number,
): Promise<void> {
  if (!Number.isFinite(bytes) || bytes <= 0) return;
  const amount = Math.ceil(bytes);

  await tx.$executeRaw`
    UPDATE "users"
    SET "usedBytes" = GREATEST(0, "usedBytes" - CAST(${amount} AS double precision))
    WHERE "id" = ${userId}
  `;
}
