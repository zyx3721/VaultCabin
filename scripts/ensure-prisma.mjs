#!/usr/bin/env node
/**
 * 确保 Prisma Client 可用：
 * - 生成目录不存在时自动生成；
 * - prisma/schema.prisma 比生成文件新时自动重新生成。
 *
 * 在 pnpm dev / pnpm build 前执行，避免清理生成目录后忘记 pnpm db:generate。
 * 生产运行包不应依赖此脚本；构建阶段应已包含生成结果。
 */
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const schemaPath = path.join(root, "prisma", "schema.prisma");
const generatedEntry = path.join(root, "src", "generated", "prisma", "index.js");

let needsGenerate = !existsSync(generatedEntry);
let reason = "未找到生成的 Prisma Client";
if (!needsGenerate && existsSync(schemaPath)) {
  if (statSync(schemaPath).mtimeMs > statSync(generatedEntry).mtimeMs) {
    needsGenerate = true;
    reason = "检测到 prisma/schema.prisma 已更新";
  }
}

if (!needsGenerate) {
  process.exit(0);
}

console.log(`[prisma] ${reason}，正在执行 prisma generate ...`);
const child = spawn(
  process.execPath,
  [path.join(root, "scripts", "with-db.mjs"), "prisma", "generate"],
  {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  },
);

child.on("error", (error) => {
  console.error(`[prisma] 自动生成失败：${error.message}`);
  console.error("[prisma] 请先执行 pnpm install，再重试。");
  process.exit(1);
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  if (code !== 0) {
    console.error("[prisma] 自动生成失败，请检查数据库配置后执行 pnpm db:generate。");
    process.exit(code ?? 1);
  }
  process.exit(0);
});
