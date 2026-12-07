#!/usr/bin/env node
/** 版本历史冒烟：上传、新版本、版本列表、回滚、永久删除。 */
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const EMAIL = process.env.SMOKE_EMAIL ?? "admin@vaultcabin.local";
const PASSWORD = process.env.SMOKE_PASSWORD ?? "Admin@123456";
let cookie = "";
const { createHash } = await import("node:crypto");
const results = [];
function record(name, passed) {
  results.push(passed);
  console.log(`${passed ? "PASS" : "FAIL"}  ${name}`);
  if (!passed) process.exitCode = 1;
}
async function request(path, options = {}, expectOk = true) {
  const headers = { ...(options.headers ?? {}) };
  if (cookie) headers.cookie = cookie;
  let body = options.body;
  if (body !== undefined && typeof body === "object" && !(body instanceof Uint8Array)) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(body);
  }
  const response = await fetch(`${BASE}${path}`, { ...options, body, headers });
  for (const value of response.headers.getSetCookie?.() ?? []) {
    if (value.startsWith("vaultcabin_session=")) cookie = value.split(";")[0];
  }
  const text = await response.text();
  let payload = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
  if (expectOk && !response.ok) throw new Error(`${path} ${response.status}: ${text.slice(0, 200)}`);
  return { status: response.status, payload };
}
async function upload(name, content, replaceFileId = null) {
  const sha256 = createHash("sha256").update(content).digest("hex");
  const init = await request("/api/uploads/init", {
    method: "POST",
    body: { name, size: content.length, mimeType: "text/plain", sha256, chunkSize: 262144, folderId: null, replaceFileId },
  });
  const data = init.payload.data;
  if (data.instant) return data.fileId;
  await request(`/api/uploads/${data.uploadId}/chunks/0`, {
    method: "PUT",
    headers: { "content-type": "application/octet-stream" },
    body: content,
  });
  const complete = await request(`/api/uploads/${data.uploadId}/complete`, { method: "POST" });
  return complete.payload.data.fileId;
}
async function download(fileId) {
  const response = await fetch(`${BASE}/api/files/${fileId}/download`, { headers: { cookie } });
  return Buffer.from(await response.arrayBuffer()).toString();
}

await request("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PASSWORD } });
const v1 = Buffer.from(`version one ${Date.now()}`);
const fileId = await upload("version-test.txt", v1);
record("上传初始版本", Boolean(fileId));

const initial = await request(`/api/files/${fileId}/versions`);
record("初始版本为 v1 且无历史", initial.payload.data.current.version === 1 && initial.payload.data.history.length === 0);

const v2 = Buffer.from(`version two ${Date.now()}`);
await upload("version-test.txt", v2, fileId);
const afterUpload = await request(`/api/files/${fileId}/versions`);
record(
  "上传新版本后 current=2 且有一条历史",
  afterUpload.payload.data.current.version === 2 && afterUpload.payload.data.history.length === 1,
);
record("新版本内容生效", (await download(fileId)) === v2.toString());

const historyVersion = afterUpload.payload.data.history[0];
const restored = await request(`/api/files/${fileId}/versions/${historyVersion.id}/restore`, { method: "POST" });
record("回滚接口返回 v3", restored.payload.data.version === 3);
record("回滚后内容恢复为 v1", (await download(fileId)) === v1.toString());

await request(`/api/files/${fileId}`, { method: "DELETE" });
const purged = await request(`/api/trash/file/${fileId}`, { method: "DELETE" });
record("永久删除含历史版本文件", purged.status === 200);

console.log(`\n${results.filter(Boolean).length}/${results.length} 项通过`);
console.log(JSON.stringify({ fileId }));
