import type { Prisma } from "@/generated/prisma";
import { formatBytes } from "@/lib/format";
import { Errors } from "@/server/http/errors";

export type QuotaTransaction = Prisma.TransactionClient;

/**
 * 在事务内原子占用配额：条件更新保证并发请求不会同时通过同一个剩余额度。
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
