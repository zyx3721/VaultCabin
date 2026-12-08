#!/usr/bin/env node
/**
 * 团队空间冒烟：创建空间、邀请成员、角色权限、空间文件隔离、回收站与成员移除。
 * 依赖 admin 账号创建测试用户；结束后由 cleanup 脚本删除测试数据。
 */
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const ADMIN_EMAIL = process.env.SMOKE_EMAIL ?? "admin@vaultcabin.local";
const ADMIN_PASSWORD = process.env.SMOKE_PASSWORD ?? "Admin@123456";
const RUN_ID = Date.now().toString(36);
const MEMBER_EMAIL = `space-smoke-${RUN_ID}@vaultcabin.local`;
const MEMBER_PASSWORD = "Space@123456";
const SPACE_NAME = `空间冒烟-${RUN_ID}`;

const { createHash } = await import("node:crypto");
const results = [];
let cookie = "";

function record(name, passed, detail = "") {
  results.push(passed);
  console.log(`${passed ? "PASS" : "FAIL"}  ${name}${detail ? `  [${detail}]` : ""}`);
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

async function upload(name, content, spaceId, replaceFileId = null) {
  const sha256 = createHash("sha256").update(content).digest("hex");
  const init = await request("/api/uploads/init", {
    method: "POST",
    body: {
      name,
      size: content.length,
      mimeType: "text/plain",
      sha256,
      chunkSize: 262144,
      folderId: null,
      replaceFileId,
      spaceId,
    },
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

function expectStatus(label, result, status) {
  record(label, result.status === status, `实际 ${result.status}，期望 ${status}`);
}

// 1. 管理员登录并创建测试成员与空间
const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
const member = await request("/api/admin/users", {
  method: "POST",
  body: {
    email: MEMBER_EMAIL,
    name: "空间测试成员",
    password: MEMBER_PASSWORD,
    role: "user",
    quotaBytes: 10 * 1024 * 1024 * 1024,
  },
});
const memberId = member.payload.data.id;
record("创建测试用户", Boolean(memberId), MEMBER_EMAIL);

const created = await request("/api/admin/spaces", {
  method: "POST",
  body: { name: SPACE_NAME, ownerId: admin.id, quotaBytes: 10 * 1024 * 1024 * 1024 },
});
const spaceId = created.payload.data.id;
record("创建团队空间", Boolean(spaceId), SPACE_NAME);

const adminSpaces = await request("/api/spaces");
record(
  "拥有者空间列表角色为 owner",
  adminSpaces.payload.data.spaces.some((space) => space.id === spaceId && space.role === "owner"),
);

// 2. 邀请只读成员
const invited = await request(`/api/spaces/${spaceId}/members`, {
  method: "POST",
  body: { email: MEMBER_EMAIL, role: "viewer" },
});
const membershipId = invited.payload.data.id;
record("邀请只读成员", Boolean(membershipId));

// 3. 成员视角验证只读权限
await login(MEMBER_EMAIL, MEMBER_PASSWORD);
const memberSpaces = await request("/api/spaces");
record(
  "成员可见空间且角色为 viewer",
  memberSpaces.payload.data.spaces.some((space) => space.id === spaceId && space.role === "viewer"),
);

const memberList = await request(`/api/files?folderId=&spaceId=${spaceId}`);
record("只读成员可浏览空间", memberList.status === 200);

const viewerUpload = await request(
  "/api/uploads/init",
  {
    method: "POST",
    body: {
      name: "viewer-denied.txt",
      size: 4,
      mimeType: "text/plain",
      sha256: createHash("sha256").update("deny").digest("hex"),
      chunkSize: 262144,
      folderId: null,
      spaceId,
    },
  },
  false,
);
expectStatus("只读成员上传被拒绝", viewerUpload, 403);

const viewerFolder = await request(
  "/api/folders",
  { method: "POST", body: { name: "viewer-folder", parentId: null, spaceId } },
  false,
);
expectStatus("只读成员新建文件夹被拒绝", viewerFolder, 403);

const viewerEmpty = await request(`/api/trash?spaceId=${spaceId}`, { method: "DELETE" }, false);
expectStatus("只读成员清空空间回收站被拒绝", viewerEmpty, 403);

// 4. 管理员上传空间文件，成员可读可下载
await login(ADMIN_EMAIL, ADMIN_PASSWORD);
const sharedContent = Buffer.from(`space shared ${RUN_ID}`);
const sharedFileId = await upload("space-smoke.txt", sharedContent, spaceId);
record("管理员上传空间文件", Boolean(sharedFileId));

await login(MEMBER_EMAIL, MEMBER_PASSWORD);
const memberFiles = await request(`/api/files?folderId=&spaceId=${spaceId}`);
record(
  "只读成员能看到空间文件",
  memberFiles.payload.data.files.some((file) => file.id === sharedFileId),
);
const download = await fetch(`${BASE}/api/files/${sharedFileId}/download`, {
  headers: { cookie },
});
record(
  "只读成员可下载空间文件",
  download.status === 200 &&
    Buffer.from(await download.arrayBuffer()).toString() === sharedContent.toString(),
);

// 5. 提升为可编辑后上传与新建文件夹
await login(ADMIN_EMAIL, ADMIN_PASSWORD);
await request(`/api/spaces/${spaceId}/members/${membershipId}`, {
  method: "PATCH",
  body: { role: "editor" },
});

await login(MEMBER_EMAIL, MEMBER_PASSWORD);
const editorContent = Buffer.from(`editor upload ${RUN_ID}`);
const editorFileId = await upload("member-edit.txt", editorContent, spaceId);
record("可编辑成员上传成功", Boolean(editorFileId));

const editorFolder = await request("/api/folders", {
  method: "POST",
  body: { name: "member-folder", parentId: null, spaceId },
});
record("可编辑成员新建文件夹成功", Boolean(editorFolder.payload.data.id));

const editorInvite = await request(
  `/api/spaces/${spaceId}/members`,
  {
    method: "POST",
    body: { email: "nobody@vaultcabin.local", role: "viewer" },
  },
  false,
);
expectStatus("可编辑成员无权邀请成员", editorInvite, 403);

const editorRename = await request(
  `/api/spaces/${spaceId}`,
  { method: "PATCH", body: { name: "改名失败" } },
  false,
);
expectStatus("可编辑成员无权重命名空间", editorRename, 403);

const personalFolder = await request("/api/folders", {
  method: "POST",
  body: { name: `personal-${RUN_ID}`, parentId: null },
});
record("成员个人空间仍可正常使用", Boolean(personalFolder.payload.data.id));

// 6. 空间回收站：删除、查看、恢复
await request(`/api/files/${editorFileId}?spaceId=${spaceId}`, { method: "DELETE" });
const trash = await request(`/api/trash?spaceId=${spaceId}`);
record(
  "空间回收站包含已删除文件",
  trash.payload.data.items.some((item) => item.id === editorFileId),
);
await request("/api/trash/restore", {
  method: "POST",
  body: { type: "file", id: editorFileId },
});
const restored = await request(`/api/files?folderId=&spaceId=${spaceId}`);
record(
  "恢复后文件回到空间",
  restored.payload.data.files.some((file) => file.id === editorFileId),
);

// 7. 管理员重命名空间
await login(ADMIN_EMAIL, ADMIN_PASSWORD);
const renamed = await request(`/api/spaces/${spaceId}`, {
  method: "PATCH",
  body: { name: `${SPACE_NAME}-改` },
});
record("管理员重命名空间成功", renamed.payload.data.name === `${SPACE_NAME}-改`);

// 8. 移除成员后失去访问权限
await request(`/api/spaces/${spaceId}/members/${membershipId}`, { method: "DELETE" });
await login(MEMBER_EMAIL, MEMBER_PASSWORD);
const removedAccess = await request(`/api/files?folderId=&spaceId=${spaceId}`, undefined, false);
expectStatus("被移除成员访问空间被拒绝", removedAccess, 403);

// 保留只读成员供 UI 验证；输出追踪 ID 供清理
await login(ADMIN_EMAIL, ADMIN_PASSWORD);
const reinvite = await request(`/api/spaces/${spaceId}/members`, {
  method: "POST",
  body: { email: MEMBER_EMAIL, role: "viewer" },
});
record("重新邀请成员用于界面验证", Boolean(reinvite.payload.data.id));

const failed = results.filter((value) => !value).length;
console.log(`\n结果：${results.length - failed}/${results.length} 通过`);
console.log(
  `TRACE=${JSON.stringify({
    spaceId,
    memberId,
    memberEmail: MEMBER_EMAIL,
    membershipId: reinvite.payload.data.id,
    fileIds: [sharedFileId, editorFileId],
    folderId: editorFolder.payload.data.id,
  })}`,
);
