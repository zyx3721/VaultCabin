#!/usr/bin/env node
/**
 * 重建数据库（仅用于重新初始化部署）：
 * 1. prisma db push --force-reset 删除并重建全部表
 * 2. prisma db seed 写入初始管理员
 *
 * 会清空数据库全部数据，必须显式传入 --yes。
 * 用法：pnpm db:reset --yes
 */
import { spawnSync as crossSpawnSync } from "cross-spawn";
import path from "node:path";
import { buildDatabaseUrl, loadEnvFile } from "./lib/env.mjs";

if (!process.argv.includes("--yes")) {
  console.error("该命令会清空数据库全部数据。确认重新初始化请执行：pnpm db:reset --yes");
  process.exit(1);
}

loadEnvFile();
if (!process.env.DATABASE_URL) {
  const url = buildDatabaseUrl();
  if (!url) {
    console.error("缺少数据库配置，请检查 .env 中的 DB_HOST/DB_NAME 等变量");
    process.exit(1);
  }
  process.env.DATABASE_URL = url;
}

const prismaBin = path.join(
  process.cwd(),
  "node_modules",
  ".bin",
  process.platform === "win32" ? "prisma.cmd" : "prisma",
);

function run(args) {
  const result = crossSpawnSync(prismaBin, args, {
    stdio: "inherit",
    env: process.env,
  });
  if (result.error) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log("正在重建数据库结构...");
run(["db", "push", "--force-reset", "--skip-generate"]);
console.log("正在写入初始数据...");
run(["db", "seed"]);
console.log("数据库已重新初始化。");
