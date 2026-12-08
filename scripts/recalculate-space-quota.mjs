#!/usr/bin/env node
/**
 * 空间配额迁移脚本：按文件实际归属重算用户个人用量与团队空间用量。
 *
 * 用法：
 *   node scripts/recalculate-space-quota.mjs            # 只打印差异，不写库
 *   node scripts/recalculate-space-quota.mjs --apply    # 写入数据库
 *
 * 口径：
 * - 个人文件（spaceId 为空）及其历史版本计入文件 owner 的 usedBytes；
 * - 团队空间文件（spaceId 非空）及其历史版本计入 Space.usedBytes；
 * - 回收站中的文件仍计入；永久删除后才会释放；
 * - 空间配额低于重算用量时，自动抬升到不低于用量的整 GB。
 */
import { createRequire } from "node:module";
import { loadEnvFile, buildDatabaseUrl } from "./lib/env.mjs";

const require = createRequire(import.meta.url);
const { PrismaClient } = require("../src/generated/prisma");

loadEnvFile();
const databaseUrl = process.env.DATABASE_URL?.trim() || buildDatabaseUrl();
if (!databaseUrl) throw new Error("缺少数据库配置");
process.env.DATABASE_URL = databaseUrl;

const apply = process.argv.includes("--apply");
const GB = 1024 ** 3;
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** index;
  return `${value >= 100 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

function fileSize(file) {
  return file.size + file.versions.reduce((sum, version) => sum + version.size, 0);
}

async function main() {
  const [files, users, spaces] = await Promise.all([
    prisma.file.findMany({
      select: {
        id: true,
        ownerId: true,
        spaceId: true,
        size: true,
        versions: { select: { size: true } },
      },
    }),
    prisma.user.findMany({
      select: { id: true, email: true, usedBytes: true, quotaBytes: true },
      orderBy: { email: "asc" },
    }),
    prisma.space.findMany({
      select: { id: true, name: true, usedBytes: true, quotaBytes: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const personalUsage = new Map();
  const spaceUsage = new Map();
  for (const file of files) {
    const size = fileSize(file);
    if (file.spaceId) {
      spaceUsage.set(file.spaceId, (spaceUsage.get(file.spaceId) ?? 0) + size);
    } else {
      personalUsage.set(file.ownerId, (personalUsage.get(file.ownerId) ?? 0) + size);
    }
  }

  const userChanges = [];
  for (const user of users) {
    const next = personalUsage.get(user.id) ?? 0;
    if (Math.abs(next - user.usedBytes) >= 1) {
      userChanges.push({ ...user, next });
    }
  }

  const spaceChanges = [];
  for (const space of spaces) {
    const usedBytes = spaceUsage.get(space.id) ?? 0;
    const quotaBytes =
      usedBytes > space.quotaBytes ? Math.ceil(usedBytes / GB) * GB : space.quotaBytes;
    if (Math.abs(usedBytes - space.usedBytes) >= 1 || quotaBytes !== space.quotaBytes) {
      spaceChanges.push({
        ...space,
        oldUsedBytes: space.usedBytes,
        oldQuotaBytes: space.quotaBytes,
        usedBytes,
        quotaBytes,
      });
    }
  }

  const oldUserTotal = users.reduce((sum, user) => sum + user.usedBytes, 0);
  const newUserTotal = users.reduce((sum, user) => sum + (personalUsage.get(user.id) ?? 0), 0);
  const oldSpaceTotal = spaces.reduce((sum, space) => sum + space.usedBytes, 0);
  const newSpaceTotal = spaces.reduce((sum, space) => sum + (spaceUsage.get(space.id) ?? 0), 0);

  console.log("空间配额重算");
  console.log(`  文件记录：${files.length}`);
  console.log(
    `  用户个人用量：${formatBytes(oldUserTotal)} -> ${formatBytes(newUserTotal)}，需调整 ${userChanges.length} 个`,
  );
  console.log(
    `  团队空间用量：${formatBytes(oldSpaceTotal)} -> ${formatBytes(newSpaceTotal)}，需调整 ${spaceChanges.length} 个`,
  );
  if (userChanges.length > 0) {
    console.log("\n用户差异（最多显示 20 个）：");
    for (const user of userChanges.slice(0, 20)) {
      console.log(`  ${user.email}: ${formatBytes(user.usedBytes)} -> ${formatBytes(user.next)}`);
    }
  }
  if (spaceChanges.length > 0) {
    console.log("\n空间差异（最多显示 20 个）：");
    for (const space of spaceChanges.slice(0, 20)) {
      console.log(
        `  ${space.name}: 用量 ${formatBytes(space.oldUsedBytes)} -> ${formatBytes(space.usedBytes)}, 配额 ${formatBytes(space.oldQuotaBytes)} -> ${formatBytes(space.quotaBytes)}`,
      );
    }
  }

  if (!apply) {
    console.log("\n当前为只读演练；确认后执行：node scripts/recalculate-space-quota.mjs --apply");
    return;
  }

  const batches = [];
  for (const user of userChanges) {
    batches.push(prisma.user.update({ where: { id: user.id }, data: { usedBytes: user.next } }));
  }
  for (const space of spaceChanges) {
    batches.push(
      prisma.space.update({
        where: { id: space.id },
        data: { usedBytes: space.usedBytes, quotaBytes: space.quotaBytes },
      }),
    );
  }
  for (let index = 0; index < batches.length; index += 100) {
    await prisma.$transaction(batches.slice(index, index + 100));
  }
  console.log(`\n已写入：用户 ${userChanges.length} 个，空间 ${spaceChanges.length} 个。`);
}

main()
  .catch((error) => {
    console.error("空间配额重算失败：", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
