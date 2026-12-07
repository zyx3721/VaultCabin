#!/usr/bin/env node
/**
 * 初始化 PostgreSQL：确保目标数据库存在。
 * 读取 .env 中的 DB_* 变量（与 with-db 一致）。
 * 用法：node scripts/init-postgres.mjs
 */

import { Client } from "pg";
import { loadEnvFile } from "./lib/env.mjs";

loadEnvFile();

const host = process.env.DB_HOST?.trim() || "127.0.0.1";
const port = Number(process.env.DB_PORT ?? 5432);
const user = process.env.DB_USER?.trim() || "postgres";
const password = process.env.DB_PASSWORD ?? "";
const database = process.env.DB_NAME?.trim() || "vaultcabin";

const admin = new Client({ host, port, user, password, database: "postgres" });

try {
  await admin.connect();
  const existing = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [database]);
  if (existing.rowCount === 0) {
    await admin.query(`CREATE DATABASE "${database}"`);
    console.log(`已创建数据库 ${database}`);
  } else {
    console.log(`数据库 ${database} 已存在`);
  }
} finally {
  await admin.end();
}