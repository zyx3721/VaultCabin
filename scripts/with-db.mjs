#!/usr/bin/env node
/**
 * 在 DB_* 环境变量与 Prisma/Next 之间搭桥：
 * 读取 .env，拼装 DATABASE_URL，再执行目标命令（跨平台）。
 *
 * 用法：node scripts/with-db.mjs <command> [...args]
 */
import { spawn as crossSpawn } from "cross-spawn";
import { buildDatabaseUrl, loadEnvFile } from "./lib/env.mjs";

loadEnvFile();

if (!process.env.DATABASE_URL) {
  const url = buildDatabaseUrl();
  if (!url) {
    console.error(
      "[with-db] 缺少数据库配置：请在 .env 中设置 DB_HOST/DB_NAME（及 DB_USER/DB_PASSWORD/DB_SSLMODE），或直接设置 DATABASE_URL",
    );
    process.exit(1);
  }
  process.env.DATABASE_URL = url;
}

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error("用法：node scripts/with-db.mjs <command> [...args]");
  process.exit(1);
}

const child = crossSpawn(args[0], args.slice(1), {
  stdio: "inherit",
  env: process.env,
});

child.on("error", (error) => {
  console.error(`[with-db] 启动命令失败：${error.message}`);
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});