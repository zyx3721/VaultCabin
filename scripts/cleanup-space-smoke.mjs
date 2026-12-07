#!/usr/bin/env node
/**
 * 清理团队空间冒烟数据：先通过 API 软删除并清空回收站（正确释放 blob 引用与配额），
 * 再删除测试空间与测试用户。仅删除 TRACE 指定的对象。
 */
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const ADMIN_EMAIL = process.env.SMOKE_EMAIL ?? "admin@vaultcabin.local";
const ADMIN_PASSWORD = process.env.SMOKE_PASSWORD ?? "Admin@123456";
const TRACE = JSON.parse(process.env.TRACE ?? "{}");
if (!TRACE.spaceId || !TRACE.memberId) {
  console.error("缺少 TRACE，无法清理");
  process.exit(1);
}

const { loadEnvFile, buildDatabaseUrl } = await import("./lib/env.mjs");
const pg = (await import("pg")).default;

let cookie = "";
async function request(path, options = {}, expectOk = true) {
  const headers = { ...(options.headers ?? {}) };
  if (cookie) headers.cookie = cookie;
  let body = options.body;
  if (body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(body);
  }
  const response = await fetch(`${BASE}${path}`, { ...options, body, headers });
  for (const value of response.headers.getSetCookie?.() ?? []) {
    if (value.startsWith("vaultcabin_session=")) cookie = value.split(";")[0];
  }
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  if (expectOk && !response.ok) {
    throw new Error(`${path} ${response.status}: ${text.slice(0, 200)}`);
  }
  return { status: response.status, payload };
}

async function login(email, password) {
  cookie = "";
  const result = await request("/api/auth/login", {
    method: "POST",
    body: { email, password },
  });
  if (!result.payload?.data?.user) throw new Error(`登录失败：${email}`);
  return result.payload.data.user;
}

await login(ADMIN_EMAIL, ADMIN_PASSWORD);

const suffix = `?spaceId=${encodeURIComponent(TRACE.spaceId)}`;
for (const fileId of TRACE.fileIds ?? []) {
  const result = await request(`/api/files/${fileId}${suffix}`, { method: "DELETE" }, false);
  console.log(`软删除文件 ${fileId}: ${result.status}`);
}
if (TRACE.folderId) {
  const result = await request(`/api/folders/${TRACE.folderId}${suffix}`, { method: "DELETE" }, false);
  console.log(`软删除文件夹 ${TRACE.folderId}: ${result.status}`);
}
const emptied = await request(`/api/trash${suffix}`, { method: "DELETE" }, false);
console.log(`清空空间回收站: ${emptied.status}`);

await login(TRACE.memberEmail, "Space@123456");
const memberFiles = await request("/api/files?folderId=");
const personalFolder = memberFiles.payload.data.folders.find((folder) =>
  folder.name.startsWith("personal-"),
);
if (personalFolder) {
  await request(`/api/folders/${personalFolder.id}`, { method: "DELETE" });
  await request("/api/trash", { method: "DELETE" });
  console.log(`已清理测试成员个人目录 ${personalFolder.name}`);
}

loadEnvFile();
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL ?? buildDatabaseUrl(),
});
await client.connect();
try {
  const remaining = await client.query(
    `select
       (select count(*) from file where "spaceId" = $1) as files,
       (select count(*) from folder where "spaceId" = $1) as folders`,
    [TRACE.spaceId],
  );
  console.log("空间剩余文件/文件夹：", remaining.rows[0]);
  if (Number(remaining.rows[0].files) > 0 || Number(remaining.rows[0].folders) > 0) {
    throw new Error("空间仍有文件或文件夹，停止删除空间");
  }
  await client.query(`delete from space where id = $1`, [TRACE.spaceId]);
  await client.query(`delete from users where id = $1`, [TRACE.memberId]);
  console.log("已删除测试空间与测试用户");
} finally {
  await client.end();
}

console.log("清理完成");
