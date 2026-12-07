/**
 * 数据库连接配置。
 * 优先使用显式 DATABASE_URL；否则由 DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD/DB_SSLMODE 拼装。
 */
export function buildDatabaseUrlFromParts(env: NodeJS.ProcessEnv = process.env): string | null {
  const host = env.DB_HOST?.trim();
  const name = env.DB_NAME?.trim();
  if (!host || !name) return null;

  const port = env.DB_PORT?.trim() || "5432";
  const user = env.DB_USER?.trim() || "postgres";
  const password = env.DB_PASSWORD ?? "";
  const sslmode = env.DB_SSLMODE?.trim();

  const params = new URLSearchParams();
  params.set("schema", env.DB_SCHEMA?.trim() || "public");
  if (sslmode) params.set("sslmode", sslmode);

  const auth = `${encodeURIComponent(user)}:${encodeURIComponent(password)}`;
  return `postgresql://${auth}@${host}:${port}/${encodeURIComponent(name)}?${params.toString()}`;
}

export function resolveDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const explicit = env.DATABASE_URL?.trim();
  if (explicit) return explicit;

  const built = buildDatabaseUrlFromParts(env);
  if (!built) {
    throw new Error(
      "数据库未配置：请设置 DB_HOST/DB_NAME（及 DB_USER/DB_PASSWORD/DB_SSLMODE），或直接设置 DATABASE_URL",
    );
  }

  env.DATABASE_URL = built;
  return built;
}