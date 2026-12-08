#!/usr/bin/env node
/**
 * 清理上传临时目录中的孤儿分片。
 * 仅删除数据库中已不存在的会话目录，或超过 24 小时未更新的残留目录。
 * 用法：pnpm storage:cleanup
 */
import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";

const storageRoot = process.env.STORAGE_ROOT || "./storage";
const tmpDir = path.resolve(storageRoot, "tmp");
const staleBefore = Date.now() - 24 * 60 * 60 * 1000;

const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

try {
  const { rows } = await client.query('SELECT "id" FROM "upload_session"');
  const activeSessions = new Set(rows.map((row) => row.id));

  let removed = 0;
  let kept = 0;
  const entries = await readdir(tmpDir, { withFileTypes: true }).catch(() => []);

  for (const entry of entries) {
    const uploadId = entry.name.endsWith(".merged")
      ? entry.name.slice(0, -".merged".length)
      : entry.name;
    const target = path.join(tmpDir, entry.name);

    if (activeSessions.has(uploadId)) {
      kept += 1;
      continue;
    }

    const info = await stat(target).catch(() => null);
    if (info && info.mtimeMs > staleBefore) {
      kept += 1;
      continue;
    }

    await rm(target, { recursive: true, force: true });
    removed += 1;
  }

  console.log(`[storage] 上传临时目录清理完成：删除 ${removed} 项，保留 ${kept} 项`);
} finally {
  await client.end();
}
