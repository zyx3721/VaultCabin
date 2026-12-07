#!/usr/bin/env node
/** 审计筛选冒烟：搜索操作者/资源/IP、时间范围、分页。 */
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3000";
let cookie = "";
const results = [];
function record(name, passed, detail = "") {
  results.push(passed);
  console.log(`${passed ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!passed) process.exitCode = 1;
}
async function request(path, options = {}) {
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
  return response.json().catch(() => null);
}

await request("/api/auth/login", {
  method: "POST",
  body: { email: "admin@vaultcabin.local", password: "Admin@123456" },
});

const all = await request("/api/admin/audit?page=1&pageSize=10");
record("默认审计列表", all?.ok === true && all.data.rows.length > 0, `total=${all?.data?.total}`);

const byUser = await request("/api/admin/audit?page=1&pageSize=10&q=admin");
record(
  "按操作者邮箱搜索",
  byUser?.ok === true && byUser.data.rows.every((row) => !row.user || row.user.email.includes("admin")),
  `matched=${byUser?.data?.total}`,
);

const byIp = await request("/api/admin/audit?page=1&pageSize=10&q=127.0.0.1");
record("按 IP 搜索", byIp?.ok === true, `matched=${byIp?.data?.total}`);

const byResource = await request("/api/admin/audit?page=1&pageSize=10&q=file");
record("按资源类型搜索", (byResource?.data?.total ?? 0) > 0, `matched=${byResource?.data?.total}`);

const today = new Date();
const from = new Date(today.getFullYear(), today.getMonth(), today.getDate()).toISOString();
const to = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59).toISOString();
const ranged = await request(`/api/admin/audit?page=1&pageSize=10&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
record("时间范围过滤", (ranged?.data?.total ?? 0) > 0, `matched=${ranged?.data?.total}`);

const future = await request("/api/admin/audit?page=1&pageSize=10&from=2099-01-01T00:00:00.000Z");
record("未来时间无结果", future?.data?.total === 0);

const page2 = await request("/api/admin/audit?page=2&pageSize=5");
record("分页参数", page2?.ok === true && page2.data.page === 2);

console.log(`\n${results.filter(Boolean).length}/${results.length} 项通过`);
