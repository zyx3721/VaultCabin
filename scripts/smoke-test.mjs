#!/usr/bin/env node
/**
 * VaultCabin 冒烟测试。
 * 用法：先启动应用（pnpm dev / pnpm start），然后执行 node scripts/smoke-test.mjs
 * 可用 BASE_URL 指定地址，默认 http://127.0.0.1:3000
 */

import { createHash, randomBytes } from "node:crypto";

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
    if (value.startsWith("vaultcabin_session=")) {
      cookie = value.split(";")[0];
    }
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

  return { status: response.status, payload, text };
}

async function login(email, password) {
  cookie = "";
  return request("/api/auth/login", { method: "POST", body: { email, password } });
}

async function main() {
  const health = await request("/api/health");
  record("健康检查", health.payload?.ok === true);

  const loginResult = await login(EMAIL, PASSWORD);
  record("账号登录", loginResult.payload?.ok === true && cookie.length > 0);

  const me = await request("/api/auth/me");
  record("获取当前用户", me.payload?.data?.user?.email === EMAIL);

  const folderName = `冒烟测试-${Date.now()}`;
  const folder = await request("/api/folders", { method: "POST", body: { name: folderName } });
  const folderId = folder.payload?.data?.id;
  record("创建文件夹", Boolean(folderId));

  // 6 MB 文件，跨两个分片
  const content = Buffer.concat([randomBytes(4 * 1024 * 1024), randomBytes(2 * 1024 * 1024)]);
  const sha256 = createHash("sha256").update(content).digest("hex");
  const chunkSize = 5 * 1024 * 1024;

  const init = await request("/api/uploads/init", {
    method: "POST",
    body: {
      name: "smoke-test.bin",
      size: content.length,
      mimeType: "application/octet-stream",
      sha256,
      chunkSize,
      folderId,
    },
  });
  const initData = init.payload?.data;
  record(
    "初始化分片上传",
    initData?.instant === false && Boolean(initData?.uploadId),
    `分片数 ${initData?.totalChunks}`,
  );

  const uploadId = initData.uploadId;
  const totalChunks = initData.totalChunks;

  for (let index = 0; index < totalChunks; index += 1) {
    const start = index * chunkSize;
    const end = Math.min(start + chunkSize, content.length);
    const chunkResult = await request(`/api/uploads/${uploadId}/chunks/${index}`, {
      method: "PUT",
      headers: { "content-type": "application/octet-stream" },
      body: content.subarray(start, end),
    });
    record(`上传分片 ${index + 1}/${totalChunks}`, chunkResult.payload?.ok === true);
  }

  const complete = await request(`/api/uploads/${uploadId}/complete`, { method: "POST" });
  const fileId = complete.payload?.data?.fileId;
  record("合并分片并落库", Boolean(fileId));

  const instantInit = await request("/api/uploads/init", {
    method: "POST",
    body: {
      name: "smoke-test-copy.bin",
      size: content.length,
      mimeType: "application/octet-stream",
      sha256,
      chunkSize,
      folderId,
    },
  });
  const instantFileId = instantInit.payload?.data?.fileId;
  record(
    "相同内容秒传",
    instantInit.payload?.data?.instant === true && Boolean(instantFileId),
  );

  const list = await request(`/api/files?folderId=${folderId}`);
  record(
    "文件夹列表包含上传文件",
    list.payload?.data?.files?.some((item) => item.id === fileId) === true,
  );

  const search = await request(`/api/files?q=smoke-test`);
  record(
    "搜索文件",
    (search.payload?.data?.files?.length ?? 0) + (search.payload?.data?.folders?.length ?? 0) >= 1,
  );

  const download = await fetch(`${BASE}/api/files/${fileId}/download`, { headers: { cookie } });
  const downloaded = Buffer.from(await download.arrayBuffer());
  record(
    "下载内容一致",
    download.ok &&
      downloaded.length === content.length &&
      createHash("sha256").update(downloaded).digest("hex") === sha256,
  );

  const rangeResponse = await fetch(`${BASE}/api/files/${fileId}/download`, {
    headers: { cookie, range: "bytes=0-1023" },
  });
  const rangeBody = Buffer.from(await rangeResponse.arrayBuffer());
  record(
    "Range 下载",
    rangeResponse.status === 206 &&
      rangeBody.length === 1024 &&
      rangeResponse.headers.get("content-range") === `bytes 0-1023/${content.length}`,
  );

  const share = await request("/api/shares", {
    method: "POST",
    body: { fileId, expiresInDays: 7, maxDownloads: 10 },
  });
  const token = share.payload?.data?.token;
  const code = share.payload?.data?.code;
  record("创建分享", Boolean(token) && Boolean(code));

  const publicShare = await request(`/api/share/${token}`);
  record("公开查询分享", publicShare.payload?.data?.needPassword === true);

  const verify = await request(`/api/share/${token}/verify`, {
    method: "POST",
    body: { password: code },
  });
  const accessToken = verify.payload?.data?.accessToken;
  record("提取码验证", Boolean(accessToken));

  const shareDownload = await fetch(
    `${BASE}/api/share/${token}/download?accessToken=${encodeURIComponent(accessToken)}`,
  );
  const shareContent = Buffer.from(await shareDownload.arrayBuffer());
  record(
    "分享下载内容一致",
    shareDownload.ok &&
      createHash("sha256").update(shareContent).digest("hex") === sha256,
  );

  // 文件夹分享：验证根目录能返回文件且可下载
  const folderShare = await request("/api/shares", { method: "POST", body: { folderId } });
  const folderToken = folderShare.payload?.data?.token;
  const folderCode = folderShare.payload?.data?.code;
  record("创建文件夹分享", Boolean(folderToken) && Boolean(folderCode));

  const folderVerify = await request(`/api/share/${folderToken}/verify`, {
    method: "POST",
    body: { password: folderCode },
  });
  const folderAccessToken = folderVerify.payload?.data?.accessToken;
  record("文件夹分享提取码验证", Boolean(folderAccessToken));

  const folderItems = await request(
    `/api/share/${folderToken}/items?accessToken=${encodeURIComponent(folderAccessToken)}`,
  );
  record(
    "文件夹分享根目录包含文件",
    folderItems.payload?.data?.items?.some((item) => item.id === fileId) === true,
  );

  const folderDownload = await fetch(
    `${BASE}/api/share/${folderToken}/download?fileId=${fileId}&accessToken=${encodeURIComponent(folderAccessToken)}`,
  );
  const folderContent = Buffer.from(await folderDownload.arrayBuffer());
  record(
    "文件夹分享内文件下载一致",
    folderDownload.ok &&
      createHash("sha256").update(folderContent).digest("hex") === sha256,
  );

  await request(`/api/files/${fileId}`, { method: "DELETE" });
  const trash = await request("/api/trash");
  record(
    "删除后进入回收站",
    trash.payload?.data?.items?.some((item) => item.id === fileId) === true,
  );

  await request("/api/trash/restore", {
    method: "POST",
    body: { type: "file", id: fileId },
  });
  const restored = await request(`/api/files?folderId=${folderId}`);
  record(
    "从回收站恢复",
    restored.payload?.data?.files?.some((item) => item.id === fileId) === true,
  );

  await request(`/api/files/${fileId}`, { method: "DELETE" });
  await request(`/api/trash/file/${fileId}`, { method: "DELETE" });
  const trashAfterPurge = await request("/api/trash");
  record(
    "永久删除",
    trashAfterPurge.payload?.data?.items?.some((item) => item.id === fileId) !== true,
  );

  await request(`/api/files/${instantFileId}`, { method: "DELETE" });
  await request(`/api/trash/file/${instantFileId}`, { method: "DELETE" });
  await request(`/api/folders/${folderId}`, { method: "DELETE" });
  await request(`/api/trash/folder/${folderId}`, { method: "DELETE" });

  const users = await request("/api/admin/users");
  record("管理员用户列表", (users.payload?.data?.users?.length ?? 0) >= 1);

  const overview = await request("/api/admin/overview");
  record("系统概览", typeof overview.payload?.data?.userCount === "number");

  const audit = await request("/api/admin/audit?page=1&pageSize=20");
  record(
    "审计日志",
    Array.isArray(audit.payload?.data?.rows) && audit.payload.data.rows.length > 0,
  );

  cookie = "";
  const anonymous = await request("/api/admin/users", {}, false);
  record("未登录访问管理接口被拒绝", anonymous.status === 401);

  const passed = results.filter((result) => result.passed).length;
  console.log(`\n${passed}/${results.length} 项通过`);
}

main().catch((error) => {
  console.error("冒烟测试中断:", error.message);
  process.exitCode = 1;
});