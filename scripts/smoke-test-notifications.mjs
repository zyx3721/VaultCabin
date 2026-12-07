#!/usr/bin/env node
/** 通知中心冒烟：分享下载触发通知、未读数、全部已读。 */
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const EMAIL = process.env.SMOKE_EMAIL ?? "admin@vaultcabin.local";
const PASSWORD = process.env.SMOKE_PASSWORD ?? "Admin@123456";
let cookie = "";
const { createHash } = await import("node:crypto");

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

const login = await request("/api/auth/login", { method: "POST", body: { email: EMAIL, password: PASSWORD } });
console.log("LOGIN", login.payload?.ok === true);

const content = Buffer.from(`通知测试 ${Date.now()}`);
const sha256 = createHash("sha256").update(content).digest("hex");
const init = await request("/api/uploads/init", {
  method: "POST",
  body: { name: "notify-test.txt", size: content.length, mimeType: "text/plain", sha256, chunkSize: 262144, folderId: null },
});
const initData = init.payload.data;
let fileId = initData.fileId;
if (!initData.instant) {
  await request(`/api/uploads/${initData.uploadId}/chunks/0`, {
    method: "PUT",
    headers: { "content-type": "application/octet-stream" },
    body: content,
  });
  const done = await request(`/api/uploads/${initData.uploadId}/complete`, { method: "POST" });
  fileId = done.payload.data.fileId;
}
console.log("UPLOAD", Boolean(fileId));

const share = await request("/api/shares", { method: "POST", body: { fileId } });
const { token, code, id: shareId } = share.payload.data;
const verify = await request(`/api/share/${token}/verify`, { method: "POST", body: { password: code } });
const accessToken = verify.payload.data.accessToken;
const download = await fetch(`${BASE}/api/share/${token}/download?accessToken=${encodeURIComponent(accessToken)}`);
await download.arrayBuffer();
console.log("SHARE_DOWNLOAD", download.ok);

const notifications = await request("/api/notifications");
const hasShareNotice = notifications.payload.data.items.some((item) => item.type === "share.download");
console.log("NOTIFICATION_SHARE_DOWNLOAD", hasShareNotice);
console.log("UNREAD", notifications.payload.data.unread);

const readAll = await request("/api/notifications/read-all", { method: "POST" });
const after = await request("/api/notifications");
console.log("READ_ALL", readAll.payload?.ok === true && after.payload.data.unread === 0);

console.log(JSON.stringify({ fileId, shareId, token, code }));
