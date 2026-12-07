#!/usr/bin/env node
/**
 * 数据库初始化（standalone 发布包专用）。
 *
 * 依次完成：
 * 1. 目标数据库不存在时创建；
 * 2. 目标 schema 下缺少 User 表时执行同目录的 schema.sql；
 * 3. 写入初始管理员，已存在则跳过。
 *
 * 用法：node db-init.mjs
 * 依赖：同目录 schema.sql；环境变量 DB_* 或 DATABASE_URL；可选 SEED_ADMIN_*。
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
import bcrypt from "bcryptjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

function loadEnvFile(file = path.resolve(process.cwd(), ".env")) {
  if (!existsSync(file)) return;

  const content = readFileSync(file, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const index = line.indexOf("=");
    if (index === -1) continue;

    const key = line.slice(0, index).trim();
    if (!key) continue;

    let value = line.slice(index + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function buildDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;

  const host = process.env.DB_HOST?.trim();
  const name = process.env.DB_NAME?.trim();
  if (!host || !name) return null;

  const port = process.env.DB_PORT?.trim() || "5432";
  const user = process.env.DB_USER?.trim() || "postgres";
  const password = process.env.DB_PASSWORD ?? "";
  const sslmode = process.env.DB_SSLMODE?.trim();

  const params = new URLSearchParams();
  params.set("schema", process.env.DB_SCHEMA?.trim() || "public");
  if (sslmode) params.set("sslmode", sslmode);

  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(name)}?${params.toString()}`;
}

function quoteIdent(value) {
  return `"${value.replace(/"/g, '""')}"`;
}

async function ensureDatabase(url) {
  const adminUrl = new URL(url);
  const database = decodeURIComponent(adminUrl.pathname.replace(/^\//, ""));
  if (!database) throw new Error("数据库名称为空，请检查 DB_NAME 或 DATABASE_URL");

  adminUrl.pathname = "/postgres";
  adminUrl.searchParams.delete("schema");

  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  try {
    const existing = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [database]);
    if (existing.rowCount === 0) {
      await admin.query(`CREATE DATABASE ${quoteIdent(database)}`);
      console.log(`已创建数据库 ${database}`);
    } else {
      console.log(`数据库 ${database} 已存在`);
    }
  } finally {
    await admin.end();
  }
}

async function ensureSchema(client, schema) {
  await client.query(`CREATE SCHEMA IF NOT EXISTS ${quoteIdent(schema)}`);
  await client.query(`SET search_path TO ${quoteIdent(schema)}`);

  const existing = await client.query(
    "SELECT 1 FROM information_schema.tables WHERE table_schema = $1 AND table_name = 'users'",
    [schema],
  );
  if (existing.rowCount > 0) {
    console.log("表结构已存在，跳过建表");
    return;
  }

  const schemaFile = path.join(SCRIPT_DIR, "schema.sql");
  if (!existsSync(schemaFile)) {
    throw new Error(`未找到 ${schemaFile}，请与 db-init.mjs 放在同一目录`);
  }

  await client.query(readFileSync(schemaFile, "utf8"));
  console.log("表结构已创建");
}

async function seedAdmin(client, schema) {
  const username = (process.env.SEED_ADMIN_USERNAME ?? "admin").trim().toLowerCase();
  const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@vaultcabin.local").trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "Admin@123";
  const name = process.env.SEED_ADMIN_NAME?.trim() || "系统管理员";

  const table = `${quoteIdent(schema)}.${quoteIdent("users")}`;
  const existing = await client.query(`SELECT 1 FROM ${table} WHERE "email" = $1`, [email]);
  if (existing.rowCount > 0) {
    console.log("管理员已存在，跳过初始化。");
    return;
  }

  await client.query(
    `INSERT INTO ${table}
       ("id", "username", "email", "passwordHash", "name", "role", "quotaBytes", "usedBytes", "status", "tokenVersion", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now(), now())`,
    [
      randomUUID(),
      username,
      email,
      await bcrypt.hash(password, 10),
      name,
      "admin",
      100 * 1024 * 1024 * 1024,
      0,
      "active",
      0,
    ],
  );

  console.log("Seed 完成：");
  console.log(`  管理员用户名：${username}`);
  console.log(`  管理员邮箱：${email}`);
  if (!process.env.SEED_ADMIN_PASSWORD) {
    console.log("  当前使用默认初始密码，请登录后立即修改，或通过 SEED_ADMIN_PASSWORD 指定。");
  }
}

async function main() {
  const envFile = process.env.DB_INIT_ENV?.trim();
  loadEnvFile(envFile ? path.resolve(envFile) : undefined);

  const url = buildDatabaseUrl();
  if (!url) {
    throw new Error(
      "缺少数据库配置：请设置 DB_HOST/DB_NAME（及 DB_USER/DB_PASSWORD/DB_SSLMODE），或直接设置 DATABASE_URL",
    );
  }

  const parsed = new URL(url);
  const schema = parsed.searchParams.get("schema") || process.env.DB_SCHEMA?.trim() || "public";

  await ensureDatabase(url);

  // schema 是 Prisma 专用参数，清理后再交给 pg，避免驱动解析未知参数。
  parsed.searchParams.delete("schema");
  const client = new Client({ connectionString: parsed.toString() });
  await client.connect();
  try {
    await ensureSchema(client, schema);
    await seedAdmin(client, schema);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(`[db-init] ${error.message}`);
  process.exit(1);
});
