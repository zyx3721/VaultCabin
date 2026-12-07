#!/usr/bin/env node
/**
 * P0/P2 专项冒烟：收藏、排序筛选分页、文件夹树懒加载、缩略图、
 * 最近访问、文件夹 ZIP、分享文件夹 ZIP、批量删除。
 * 用法：BASE_URL=http://127.0.0.1:3103 node scripts/smoke-test-p0p2.mjs
 */

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const EMAIL = process.env.SMOKE_EMAIL ?? "admin@vaultcabin.local";
const PASSWORD = process.env.SMOKE_PASSWORD ?? "Admin@123456";

const results = [];
let cookie = "";

function record(name, passed, detail = "") {
  results.push({ name, passed });
  console.log(`${passed ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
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

  const response = await fetch(`${BASE}${path}`, {
    ...options,
    body,
    headers,
    redirect: "manual",
  });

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
    throw new Error(`${path} 返回 ${response.status}: ${text.slice(0, 300)}`);
  }

  return { status: response.status, payload, text, headers: response.headers };
}

async function upload(name, mimeType, content, folderId) {
  const { createHash } = await import("node:crypto");
  const sha256 = createHash("sha256").update(content).digest("hex");
  const chunkSize = 262144;

  const init = await request("/api/uploads/init", {
    method: "POST",
    body: { name, size: content.length, mimeType, sha256, chunkSize, folderId },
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

async function main() {
  const login = await request("/api/auth/login", {
    method: "POST",
    body: { email: EMAIL, password: PASSWORD },
  });
  record("登录", login.payload?.ok === true);

  const folderName = `P0P2测试-${Date.now()}`;
  const folder = await request("/api/folders", { method: "POST", body: { name: folderName } });
  const folderId = folder.payload.data.id;
  const sub = await request("/api/folders", {
    method: "POST",
    body: { name: "子目录", parentId: folderId },
  });
  const subFolderId = sub.payload.data.id;
  record("创建文件夹与子目录", Boolean(folderId && subFolderId));

  // 1x1 PNG
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  const pngId = await upload("thumb-test.png", "image/png", png, folderId);
  const textContent = Buffer.from(`P0P2 测试文本 ${Date.now()}`);
  const txtId = await upload("note.txt", "text/plain", textContent, subFolderId);
  record("上传图片与文本", Boolean(pngId && txtId));

  // 收藏与取消
  await request("/api/favorites", {
    method: "POST",
    body: { fileId: pngId, favorite: true },
  });
  const favorites = await request("/api/favorites");
  record(
    "收藏文件",
    favorites.payload.data.items.some((item) => item.id === pngId && item.starred),
  );
  await request("/api/favorites", {
    method: "POST",
    body: { fileId: pngId, favorite: false },
  });
  const favoritesAfter = await request("/api/favorites");
  record(
    "取消收藏",
    !favoritesAfter.payload.data.items.some((item) => item.id === pngId),
  );

  // 排序筛选分页
  const sorted = await request(
    `/api/files?folderId=${folderId}&sort=size&order=desc&type=image&limit=1`,
  );
  record(
    "排序筛选分页",
    sorted.payload.data.files.some((file) => file.id === pngId) &&
      sorted.payload.data.files.length <= 1,
  );

  // 文件夹树懒加载
  const rootChildren = await request(`/api/folders/tree?parentId=${folderId}`);
  record(
    "文件夹树懒加载",
    rootChildren.payload.data.folders.some((item) => item.id === subFolderId),
  );

  // 缩略图
  const thumbnail = await fetch(`${BASE}/api/files/${pngId}/thumbnail`, {
    headers: { cookie },
  });
  const thumbBytes = Buffer.from(await thumbnail.arrayBuffer());
  record(
    "图片缩略图",
    thumbnail.ok &&
      thumbnail.headers.get("content-type") === "image/webp" &&
      thumbBytes.subarray(0, 4).toString("ascii") === "RIFF",
  );

  // 最近访问（预览触发记录）
  await request(`/api/files/${pngId}/preview`, {}, false);
  const recent = await request("/api/files/recent");
  record(
    "最近访问记录",
    recent.payload.data.items.some((item) => item.id === pngId),
  );

  // 文件夹 ZIP
  const folderZip = await fetch(`${BASE}/api/folders/${folderId}/download`, {
    headers: { cookie },
  });
  const folderZipBytes = Buffer.from(await folderZip.arrayBuffer());
  record(
    "文件夹 ZIP 下载",
    folderZip.ok &&
      folderZip.headers.get("content-type") === "application/zip" &&
      folderZipBytes.subarray(0, 2).toString("ascii") === "PK",
  );

  // 分享文件夹 ZIP
  const share = await request("/api/shares", { method: "POST", body: { folderId } });
  const token = share.payload.data.token;
  const code = share.payload.data.code;
  const shareId = share.payload.data.id;
  const verify = await request(`/api/share/${token}/verify`, {
    method: "POST",
    body: { password: code },
  });
  const accessToken = verify.payload.data.accessToken;
  const shareZip = await fetch(
    `${BASE}/api/share/${token}/download?accessToken=${encodeURIComponent(accessToken)}`,
  );
  const shareZipBytes = Buffer.from(await shareZip.arrayBuffer());
  record(
    "分享文件夹 ZIP 下载",
    shareZip.ok &&
      shareZip.headers.get("content-type") === "application/zip" &&
      shareZipBytes.subarray(0, 2).toString("ascii") === "PK",
  );

  // 批量删除
  const batch = await request("/api/files/batch", {
    method: "POST",
    body: { action: "delete", fileIds: [pngId, txtId], folderIds: [] },
  });
  record("批量删除", batch.payload.data.deleted === 2);

  const trash = await request("/api/trash");
  record(
    "批量删除进入回收站",
    trash.payload.data.items.some((item) => item.id === pngId) &&
      trash.payload.data.items.some((item) => item.id === txtId),
  );

  for (const id of [pngId, txtId]) {
    await request(`/api/trash/file/${id}`, { method: "DELETE" });
  }
  await request(`/api/shares/${shareId}`, { method: "DELETE" });
  await request(`/api/folders/${folderId}`, { method: "DELETE" });
  await request(`/api/trash/folder/${folderId}`, { method: "DELETE" });

  const passed = results.filter((item) => item.passed).length;
  console.log(`\n${passed}/${results.length} 项通过`);
}

main().catch((error) => {
  console.error("专项冒烟中断:", error.message);
  process.exitCode = 1;
});