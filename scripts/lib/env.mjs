import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/** 读取 .env（不覆盖已存在的进程环境变量），支持 KEY=VALUE 与引号包裹。 */
export function loadEnvFile(file = path.resolve(process.cwd(), ".env")) {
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

/** 由 DB_* 变量拼装 PostgreSQL 连接串；已存在 DATABASE_URL 时优先使用。 */
export function buildDatabaseUrl() {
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