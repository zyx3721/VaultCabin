#!/usr/bin/env node
/**
 * 账号体系 v2 冒烟：
 * 用户名/邮箱登录、用户管理用户名、认证配置、登录方式开关、
 * 企业微信授权跳转、SMTP 找回密码全链路。
 *
 * 需要本地可用的 3103 实例；脚本自带最小 SMTP 服务用于收信。
 */
import net from "node:net";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const ADMIN_EMAIL = process.env.SMOKE_EMAIL ?? "admin@vaultcabin.local";
const ADMIN_PASSWORD = process.env.SMOKE_PASSWORD ?? "Admin@123";
const RUN_ID = Date.now().toString(36);

const { loadEnvFile, buildDatabaseUrl } = await import("./lib/env.mjs");
const pg = (await import("pg")).default;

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
  if (body !== undefined && typeof body === "object") {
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
  return { status: response.status, payload, headers: response.headers };
}

async function login(identifier, password, method = "local", expectOk = true) {
  cookie = "";
  return request(
    "/api/auth/login",
    { method: "POST", body: { identifier, password, method } },
    expectOk,
  );
}

function startSmtpServer() {
  return new Promise((resolve) => {
    const messages = [];
    const server = net.createServer((socket) => {
      socket.setEncoding("utf8");
      socket.write("220 vaultcabin-test ESMTP\r\n");
      let buffer = "";
      let inData = false;
      let data = "";
      socket.on("data", (chunk) => {
        buffer += chunk;
        for (;;) {
          if (inData) {
            const end = buffer.indexOf("\r\n.\r\n");
            if (end === -1) return;
            data += buffer.slice(0, end);
            buffer = buffer.slice(end + 5);
            messages.push(data);
            data = "";
            inData = false;
            socket.write("250 2.0.0 OK\r\n");
            continue;
          }
          const lineEnd = buffer.indexOf("\r\n");
          if (lineEnd === -1) return;
          const line = buffer.slice(0, lineEnd);
          buffer = buffer.slice(lineEnd + 2);
          const upper = line.toUpperCase();
          if (upper.startsWith("EHLO") || upper.startsWith("HELO")) {
            socket.write("250-vaultcabin-test\r\n250 SIZE 10485760\r\n");
          } else if (upper.startsWith("MAIL FROM") || upper.startsWith("RCPT TO")) {
            socket.write("250 OK\r\n");
          } else if (upper === "DATA") {
            inData = true;
            socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
          } else if (upper === "QUIT") {
            socket.write("221 Bye\r\n");
            socket.end();
          } else {
            socket.write("250 OK\r\n");
          }
        }
      });
    });
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, port: server.address().port, messages });
    });
  });
}

function decodeQuotedPrintable(text) {
  return text
    .replace(/=\r?\n/g, "")
    .replace(/=3D/gi, "=")
    .replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

async function waitForLink(messages, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (messages.length > 0) {
      const decoded = decodeQuotedPrintable(messages.join("\n"));
      const match = decoded.match(/https?:\/\/[^\s"'<>]+reset-password\?token=[A-Za-z0-9_%.-]+/);
      if (match) return match[0];
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
}

const smtp = await startSmtpServer();
const tempUsername = `authtest${RUN_ID}`;
let tempEmail = `${tempUsername}@vaultcabin.local`;
const initialPassword = "Init@12345";
const newPassword = "Reset@12345";
let tempUserId = null;
let adminCookie = "";

try {
  // 1. 用户名/邮箱登录
  const byUsername = await login("admin", ADMIN_PASSWORD);
  record("用户名登录成功", byUsername.status === 200);
  adminCookie = cookie;

  const byEmail = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  record("邮箱登录成功", byEmail.status === 200);
  adminCookie = cookie;

  const wrong = await login("admin", "wrong-password", "local", false);
  record("错误密码返回 401", wrong.status === 401, `实际 ${wrong.status}`);

  const methodsBefore = await request("/api/auth/methods");
  record(
    "初始仅本地登录，无外部认证与找回密码",
    methodsBefore.payload.data.ldap.enabled === false &&
      methodsBefore.payload.data.wecom.enabled === false &&
      methodsBefore.payload.data.passwordReset.enabled === false,
  );

  // 2. 用户管理用户名
  cookie = adminCookie;
  const created = await request("/api/admin/users", {
    method: "POST",
    body: {
      username: tempUsername,
      email: tempEmail,
      name: "认证测试用户",
      password: initialPassword,
      role: "user",
      quotaBytes: 10 * 1024 * 1024 * 1024,
    },
  });
  tempUserId = created.payload.data.id;
  record("创建带用户名的用户", created.payload.data.username === tempUsername);

  const userLogin = await login(tempUsername, initialPassword);
  record("新用户可用用户名登录", userLogin.status === 200);
  let tempCookie = cookie;

  const changedEmail = `changed-${RUN_ID}@vaultcabin.local`;
  const wrongEmailPassword = await request(
    "/api/auth/me",
    {
      method: "PATCH",
      body: { email: changedEmail, currentPassword: "wrong-password" },
    },
    false,
  );
  record("修改邮箱需校验当前密码", wrongEmailPassword.status === 422);

  const selfEmailChange = await request("/api/auth/me", {
    method: "PATCH",
    body: { email: changedEmail, currentPassword: initialPassword },
  });
  record("用户可修改自己的邮箱", selfEmailChange.status === 200);
  tempEmail = changedEmail;

  const oldEmailLogin = await login(`${tempUsername}@vaultcabin.local`, initialPassword, "local", false);
  record("旧邮箱不可再登录", oldEmailLogin.status === 401, `实际 ${oldEmailLogin.status}`);
  const newEmailLogin = await login(changedEmail, initialPassword);
  record("新邮箱可登录", newEmailLogin.status === 200);
  tempCookie = cookie;

  const renamed = `renamed${RUN_ID}`;
  cookie = adminCookie;
  await request(`/api/admin/users/${tempUserId}`, {
    method: "PATCH",
    body: { username: renamed, name: "认证测试用户（改名）" },
  });
  const users = await request("/api/admin/users");
  record(
    "用户管理可修改用户名",
    users.payload.data.users.some(
      (user) => user.id === tempUserId && user.username === renamed,
    ),
  );

  const renamedLogin = await login(renamed, initialPassword);
  record("修改后的用户名可登录", renamedLogin.status === 200);
  tempCookie = cookie;

  // 3. AD/LDAP 配置与登录方式开关
  cookie = adminCookie;
  const ldapSaved = await request("/api/admin/auth/ldap", {
    method: "PUT",
    body: {
      enabled: true,
      name: "AD/LDAP",
      host: "127.0.0.1",
      port: 1,
      baseDN: "DC=test,DC=local",
      bindDN: "CN=svc,DC=test,DC=local",
      bindPassword: "test-password",
      userFilter: "(sAMAccountName=%{user})",
      useTLS: false,
      startTLS: false,
      insecureSkipVerify: false,
      timeoutSeconds: 3,
    },
  });
  record("保存并启用 AD/LDAP 配置", ldapSaved.status === 200);

  const methodsLdap = await request("/api/auth/methods");
  record("配置后登录方式出现 AD/LDAP", methodsLdap.payload.data.ldap.enabled === true);

  const ldapTest = await request(
    "/api/admin/auth/test",
    { method: "POST", body: { provider: "ldap" } },
    false,
  );
  record(
    "LDAP 测试对不可达服务返回错误",
    [400, 502].includes(ldapTest.status),
    `实际 ${ldapTest.status}`,
  );

  const ldapLogin = await login(renamed, "whatever", "ldap", false);
  record(
    "LDAP 服务不可达时登录返回失败",
    [401, 502].includes(ldapLogin.status),
    `实际 ${ldapLogin.status}`,
  );

  // 4. 企业微信配置、授权跳转与绑定入口
  cookie = adminCookie;
  const wecomSaved = await request("/api/admin/auth/wecom", {
    method: "PUT",
    body: {
      enabled: true,
      name: "企业微信",
      corpid: "ww-test-corp",
      agentid: "1000002",
      secret: "test-secret",
      redirectUri: `${BASE}/api/auth/wecom/callback`,
    },
  });
  record("保存并启用企业微信配置", wecomSaved.status === 200);

  const methodsWecom = await request("/api/auth/methods");
  record("配置后登录方式出现企业微信", methodsWecom.payload.data.wecom.enabled === true);

  const startResponse = await fetch(`${BASE}/api/auth/wecom/start`, { redirect: "manual" });
  const startLocation = startResponse.headers.get("location") ?? "";
  record(
    "企业微信登录跳转包含企微授权地址与 state",
    startResponse.status >= 300 &&
      startResponse.status < 400 &&
      startLocation.startsWith("https://login.work.weixin.qq.com/") &&
      startLocation.includes("appid=ww-test-corp") &&
      startLocation.includes("state="),
    `实际 ${startResponse.status}`,
  );

  const callbackResponse = await fetch(
    `${BASE}/api/auth/wecom/callback?code=bad&state=bad`,
    { redirect: "manual" },
  );
  record(
    "企业微信无效 state 回调被拒绝",
    (callbackResponse.headers.get("location") ?? "").includes("error=wecom_state_expired"),
  );

  cookie = tempCookie;
  const bindStart = await fetch(`${BASE}/api/auth/wecom/bind/start`, {
    redirect: "manual",
    headers: { cookie },
  });
  record(
    "已登录用户可发起企业微信绑定",
    (bindStart.headers.get("location") ?? "").startsWith(
      "https://login.work.weixin.qq.com/",
    ),
  );

  // 5. SMTP 与找回密码全链路
  cookie = adminCookie;
  const smtpSaved = await request("/api/admin/auth/smtp", {
    method: "PUT",
    body: {
      enabled: true,
      name: "邮件通知",
      host: "127.0.0.1",
      port: smtp.port,
      secure: false,
      startTLS: false,
      allowInsecureAuth: true,
      insecureSkipVerify: true,
      user: "",
      fromEmail: "noreply@vaultcabin.local",
      fromName: "VaultCabin",
      publicBaseUrl: BASE,
      allowPasswordReset: true,
      resetTtlMinutes: 30,
    },
  });
  record("保存并启用 SMTP 与找回密码", smtpSaved.status === 200);

  const methodsReset = await request("/api/auth/methods");
  record("配置后出现找回密码入口", methodsReset.payload.data.passwordReset.enabled === true);

  const forgot = await request("/api/auth/forgot-password", {
    method: "POST",
    body: { identifier: tempEmail },
  });
  record("找回密码请求返回成功", forgot.status === 200);

  const link = await waitForLink(smtp.messages);
  record("收到密码重置邮件并解析出链接", Boolean(link));
  if (!link) {
    console.log(`  SMTP 收信数量：${smtp.messages.length}`);
    if (smtp.messages[0]) console.log(smtp.messages[0].slice(0, 600));
  }

  if (link) {
    const token = new URL(link).searchParams.get("token");
    const reset = await request("/api/auth/reset-password", {
      method: "POST",
      body: { token, password: newPassword },
    });
    record("使用邮件令牌重置密码", reset.status === 200);

    const reused = await request(
      "/api/auth/reset-password",
      { method: "POST", body: { token, password: "Another@12345" } },
      false,
    );
    record("重置令牌不可重复使用", reused.status === 422, `实际 ${reused.status}`);

    const newLogin = await login(renamed, newPassword);
    record("新密码登录成功", newLogin.status === 200);

    const oldLogin = await login(renamed, initialPassword, "local", false);
    record("旧密码登录失败", oldLogin.status === 401, `实际 ${oldLogin.status}`);
  }

  // 6. 清理认证配置，恢复默认登录方式
  cookie = adminCookie;
  await request("/api/admin/auth/ldap", {
    method: "PUT",
    body: {
      enabled: false,
      name: "AD/LDAP",
      host: "",
      port: 389,
      baseDN: "",
      bindDN: "",
      userFilter: "(sAMAccountName=%{user})",
      useTLS: false,
      startTLS: false,
      insecureSkipVerify: false,
      timeoutSeconds: 8,
    },
  });
  await request("/api/admin/auth/wecom", {
    method: "PUT",
    body: {
      enabled: false,
      name: "企业微信",
      corpid: "",
      agentid: "",
      redirectUri: "",
    },
  });
  await request("/api/admin/auth/smtp", {
    method: "PUT",
    body: {
      enabled: false,
      name: "邮件通知",
      host: "",
      port: 465,
      secure: true,
      startTLS: false,
      allowInsecureAuth: false,
      insecureSkipVerify: false,
      user: "",
      fromEmail: "",
      fromName: "VaultCabin",
      publicBaseUrl: "",
      allowPasswordReset: false,
      resetTtlMinutes: 30,
    },
  });
} finally {
  smtp.server.close();

  loadEnvFile();
  const client = new pg.Client({
    connectionString: process.env.DATABASE_URL ?? buildDatabaseUrl(),
  });
  await client.connect();
  try {
    if (tempUserId) {
      await client.query(`delete from audit_log where "resourceId" = $1`, [tempUserId]);
      await client.query(`delete from users where id = $1`, [tempUserId]);
    }
    await client.query(
      `delete from auth_provider_config where provider in ('ldap','wecom','smtp')`,
    );
    console.log("已清理测试用户与认证配置");
  } finally {
    await client.end();
  }
}

const failed = results.filter((value) => !value).length;
console.log(`\n结果：${results.length - failed}/${results.length} 通过`);
