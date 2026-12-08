#!/usr/bin/env node
/**
 * 生成 VaultCabin 演示数据，用于本地截图与功能展示。
 *
 * 用法：node scripts/seed-demo.mjs [--force]
 * 说明：数据归属 demo@vaultcabin.local；--force 会先清理该账号的演示数据再重建。
 */
import { createHash } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { loadEnvFile, buildDatabaseUrl } from "./lib/env.mjs";

const require = createRequire(import.meta.url);
const { PrismaClient } = require("../src/generated/prisma");
const bcrypt = require("bcryptjs");
const ExcelJS = require("exceljs");
const archiver = require("archiver");
const sharp = require("sharp");

loadEnvFile();
const databaseUrl = process.env.DATABASE_URL?.trim() || buildDatabaseUrl();
if (!databaseUrl) {
  throw new Error("缺少数据库配置：请设置 DB_* 或 DATABASE_URL");
}
process.env.DATABASE_URL = databaseUrl;

const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
const STORAGE_ROOT = path.resolve(process.env.STORAGE_ROOT ?? "storage");
const DEMO_EMAIL = "demo@vaultcabin.local";
const DEMO_PASSWORD = "Demo@123456";
const GB = 1024 * 1024 * 1024;
const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const force = process.argv.includes("--force");

const MIME = {
  md: "text/markdown; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  pdf: "application/pdf",
  png: "image/png",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  zip: "application/zip",
};

function daysAgo(days, hours = 0) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000 - hours * 60 * 60 * 1000);
}

function xmlEscape(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function pdfEscape(value) {
  return String(value).replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function makePdf(title, lines) {
  const content = [
    `BT /F1 22 Tf 58 780 Td (${pdfEscape(title)}) Tj ET`,
    ...lines.map((line, index) => `BT /F1 11 Tf 58 ${746 - index * 22} Td (${pdfEscape(line)}) Tj ET`),
  ].join("\n");

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });

  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return Buffer.from(pdf, "latin1");
}

async function makePng({ title, subtitle, from = "#2563eb", to = "#7c3aed" }) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/>
  </linearGradient></defs>
  <rect width="1200" height="800" fill="url(#g)"/>
  <circle cx="1010" cy="150" r="190" fill="rgba(255,255,255,0.12)"/>
  <circle cx="880" cy="650" r="260" fill="rgba(255,255,255,0.08)"/>
  <rect x="80" y="82" width="76" height="76" rx="20" fill="rgba(255,255,255,0.22)"/>
  <text x="80" y="320" font-family="Arial, Helvetica, sans-serif" font-size="62" font-weight="700" fill="#ffffff">${xmlEscape(title)}</text>
  <text x="82" y="382" font-family="Arial, Helvetica, sans-serif" font-size="26" fill="rgba(255,255,255,0.82)">${xmlEscape(subtitle)}</text>
  <rect x="80" y="680" width="220" height="8" rx="4" fill="rgba(255,255,255,0.55)"/>
</svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

function zipEntries(entries) {
  return new Promise((resolve, reject) => {
    const archive = new archiver.ZipArchive({ zlib: { level: 9 } });
    const chunks = [];
    archive.on("data", (chunk) => chunks.push(chunk));
    archive.on("error", reject);
    archive.on("end", () => resolve(Buffer.concat(chunks)));
    for (const [name, content] of entries) {
      archive.append(content, { name });
    }
    archive.finalize();
  });
}

async function makeXlsx(sheets) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "VaultCabin";
  workbook.created = new Date();

  for (const sheet of sheets) {
    const worksheet = workbook.addWorksheet(sheet.name);
    worksheet.columns = sheet.columns.map((column) => ({
      header: column,
      key: column,
      width: Math.max(16, column.length * 3 + 6),
    }));
    worksheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    worksheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF2563EB" },
    };
    for (const row of sheet.rows) worksheet.addRow(row);
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

async function makeDocx(title, paragraphs) {
  const body = [
    `<w:p><w:r><w:rPr><w:b/><w:sz w:val="32"/></w:rPr><w:t xml:space="preserve">${xmlEscape(title)}</w:t></w:r></w:p>`,
    ...paragraphs.map(
      (paragraph) =>
        `<w:p><w:r><w:t xml:space="preserve">${xmlEscape(paragraph)}</w:t></w:r></w:p>`,
    ),
  ].join("");

  return zipEntries([
    [
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`,
    ],
    [
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
    ],
    [
      "word/_rels/document.xml.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    ],
    [
      "word/styles.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
</w:styles>`,
    ],
    [
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${body}<w:sectPr/></w:body>
</w:document>`,
    ],
  ]);
}

function markdown(title, sections) {
  return Buffer.from(
    `# ${title}\n\n${sections
      .map((section) => `## ${section.heading}\n\n${section.body}`)
      .join("\n\n")}\n`,
    "utf8",
  );
}

function text(value) {
  return Buffer.from(`${value}\n`, "utf8");
}

let usedBytes = 0;
const spaceUsedBytes = new Map();

async function ensureBlob(buffer) {
  const sha256 = createHash("sha256").update(buffer).digest("hex");
  const storageKey = `${sha256.slice(0, 2)}/${sha256}`;
  const target = path.join(STORAGE_ROOT, storageKey);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, buffer);

  let blob = await prisma.blob.findUnique({ where: { sha256 } });
  if (!blob) {
    blob = await prisma.blob.create({
      data: {
        sha256,
        size: buffer.length,
        storageKey,
        refCount: 0,
      },
    });
  }
  return blob;
}

async function createFile({
  name,
  content,
  mimeType,
  folderId = null,
  spaceId = null,
  ownerId,
  createdAt,
  lastAccessedAt = null,
  versions = [],
}) {
  const blob = await ensureBlob(content);
  const file = await prisma.file.create({
    data: {
      name,
      ownerId,
      folderId,
      spaceId,
      blobId: blob.id,
      size: blob.size,
      mimeType,
      sha256: blob.sha256,
      currentVersion: versions.length + 1,
      createdAt,
      updatedAt: createdAt,
      lastAccessedAt,
    },
  });
  await prisma.blob.update({
    where: { id: blob.id },
    data: { refCount: { increment: 1 } },
  });

  let total = blob.size;
  for (const [index, version] of versions.entries()) {
    const versionBlob = await ensureBlob(version.content);
    await prisma.fileVersion.create({
      data: {
        fileId: file.id,
        blobId: versionBlob.id,
        size: versionBlob.size,
        sha256: versionBlob.sha256,
        version: index + 1,
        createdAt: version.createdAt,
      },
    });
    await prisma.blob.update({
      where: { id: versionBlob.id },
      data: { refCount: { increment: 1 } },
    });
    total += versionBlob.size;
  }

  if (spaceId) {
    spaceUsedBytes.set(spaceId, (spaceUsedBytes.get(spaceId) ?? 0) + total);
  } else {
    usedBytes += total;
  }
  return file;
}

async function createFolder({
  name,
  ownerId,
  parentId = null,
  spaceId = null,
  createdAt,
  deletedAt = null,
}) {
  return prisma.folder.create({
    data: {
      name,
      ownerId,
      parentId,
      spaceId,
      createdAt,
      updatedAt: createdAt,
      deletedAt,
    },
  });
}

async function createSpace({ name, ownerId, members, createdAt }) {
  const space = await prisma.space.create({
    data: { name, ownerId, quotaBytes: 100 * GB, createdAt, updatedAt: createdAt },
  });
  await prisma.spaceMember.createMany({
    data: members.map((member) => ({
      spaceId: space.id,
      userId: member.userId,
      role: member.role,
      createdAt,
    })),
  });
  return space;
}

async function upsertUser({ email, username, name, role }) {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  return prisma.user.upsert({
    where: { email },
    update: { username, name, role, passwordHash, status: "active", quotaBytes: 100 * GB },
    create: {
      email,
      username,
      name,
      role,
      passwordHash,
      status: "active",
      quotaBytes: 100 * GB,
    },
  });
}

async function recalcBlobs() {
  const blobs = await prisma.blob.findMany();
  for (const blob of blobs) {
    const [fileCount, versionCount] = await Promise.all([
      prisma.file.count({ where: { blobId: blob.id } }),
      prisma.fileVersion.count({ where: { blobId: blob.id } }),
    ]);
    const refCount = fileCount + versionCount;
    if (refCount === 0) {
      await prisma.blob.delete({ where: { id: blob.id } });
      await rm(path.join(STORAGE_ROOT, blob.storageKey), { force: true });
    } else if (refCount !== blob.refCount) {
      await prisma.blob.update({ where: { id: blob.id }, data: { refCount } });
    }
  }
}

async function cleanupDemo(userId) {
  await prisma.space.deleteMany({ where: { ownerId: userId } });
  await prisma.spaceMember.deleteMany({ where: { userId } });
  await prisma.share.deleteMany({ where: { ownerId: userId } });
  await prisma.favorite.deleteMany({ where: { userId } });
  await prisma.notification.deleteMany({ where: { userId } });
  await prisma.auditLog.deleteMany({ where: { userId } });
  await prisma.file.deleteMany({ where: { ownerId: userId } });
  await prisma.folder.deleteMany({ where: { ownerId: userId } });
  await prisma.user.update({ where: { id: userId }, data: { usedBytes: 0 } });
  await recalcBlobs();
}

async function createShares({ whitePaper, designFolder, requirementFile }) {
  try {
    const login = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: DEMO_EMAIL, password: DEMO_PASSWORD }),
    });
    if (!login.ok) {
      console.warn("  ! 登录失败，跳过分享创建，可在界面中手动创建");
      return;
    }

    const cookie = (login.headers.getSetCookie?.() ?? [])
      .map((value) => value.split(";")[0])
      .find((value) => value.startsWith("vaultcabin_session="));
    if (!cookie) {
      console.warn("  ! 未获取到会话 Cookie，跳过分享创建");
      return;
    }

    const shares = [
      {
        label: "产品白皮书（提取码 CV2026）",
        body: { fileId: whitePaper.id, password: "CV2026", expiresInDays: 30, maxDownloads: 200 },
      },
      {
        label: "设计素材文件夹（提取码 DESIGN）",
        body: { folderId: designFolder.id, password: "DESIGN", expiresInDays: null, maxDownloads: null },
      },
      {
        label: "需求规格说明书（自动提取码）",
        body: { fileId: requirementFile.id, password: null, expiresInDays: 7, maxDownloads: 50 },
      },
    ];

    for (const share of shares) {
      const response = await fetch(`${BASE_URL}/api/shares`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify(share.body),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.data?.token) {
        console.warn(`  ! 创建分享失败：${share.label}`);
        continue;
      }
      const code = payload.data.code ? ` 提取码 ${payload.data.code}` : "";
      console.log(`  - ${share.label}${code}  ${BASE_URL}/s/${payload.data.token}`);
    }
  } catch (error) {
    console.warn(`  ! 分享创建跳过：${error.message}`);
  }
}

async function main() {
  await prisma.$connect();
  console.log("正在准备演示账号...");

  let demo = await prisma.user.findUnique({ where: { email: DEMO_EMAIL } });
  if (demo && !force) {
    console.log("演示数据已存在；如需重建，请执行：node scripts/seed-demo.mjs --force");
    return;
  }
  if (demo) {
    console.log("清理旧的演示数据...");
    await cleanupDemo(demo.id);
  }

  demo = await upsertUser({ email: DEMO_EMAIL, username: "demo", name: "林晓", role: "admin" });
  const chen = await upsertUser({
    email: "liang.chen@vaultcabin.local",
    username: "liangchen",
    name: "陈亮",
    role: "user",
  });
  const wang = await upsertUser({
    email: "wang.min@vaultcabin.local",
    username: "wangmin",
    name: "王敏",
    role: "user",
  });

  console.log("正在创建文件夹与文件...");

  const product = await createFolder({ name: "产品与方案", ownerId: demo.id, createdAt: daysAgo(46) });
  const roadmapFolder = await createFolder({
    name: "2026 产品路线图",
    ownerId: demo.id,
    parentId: product.id,
    createdAt: daysAgo(41),
  });
  const design = await createFolder({ name: "设计素材", ownerId: demo.id, createdAt: daysAgo(39) });
  const brandFolder = await createFolder({
    name: "品牌视觉",
    ownerId: demo.id,
    parentId: design.id,
    createdAt: daysAgo(36),
  });
  const contracts = await createFolder({ name: "客户与合同", ownerId: demo.id, createdAt: daysAgo(31) });
  const meetings = await createFolder({ name: "会议与记录", ownerId: demo.id, createdAt: daysAgo(21) });
  const archive = await createFolder({ name: "项目归档", ownerId: demo.id, createdAt: daysAgo(16) });
  const marketing = await createFolder({ name: "市场资料", ownerId: demo.id, createdAt: daysAgo(15) });
  const training = await createFolder({ name: "培训资料", ownerId: demo.id, createdAt: daysAgo(14) });
  const oldFolder = await createFolder({
    name: "旧版资料",
    ownerId: demo.id,
    createdAt: daysAgo(70),
    deletedAt: daysAgo(3),
  });

  const whitePaper = await createFile({
    name: "VaultCabin 产品白皮书.pdf",
    ownerId: demo.id,
    content: makePdf("VaultCabin Product Whitepaper", [
      "Private deployment file platform",
      "Content-addressed storage - instant upload - secure sharing",
      "Version 2026.11",
      "vaultcabin.example.com",
    ]),
    mimeType: MIME.pdf,
    createdAt: daysAgo(6),
    lastAccessedAt: daysAgo(0, 2),
  });

  await createFile({
    name: "2026 年度预算明细.xlsx",
    ownerId: demo.id,
    content: await makeXlsx([
      {
        name: "年度预算",
        columns: ["部门", "预算科目", "Q1", "Q2", "Q3", "Q4", "合计"],
        rows: [
          ["产品研发", "人力成本", 120, 126, 132, 140, 518],
          ["产品研发", "云服务", 18, 20, 22, 24, 84],
          ["市场运营", "活动推广", 30, 45, 38, 52, 165],
          ["市场运营", "内容制作", 12, 15, 14, 18, 59],
          ["职能支持", "办公与差旅", 8, 9, 9, 10, 36],
        ],
      },
    ]),
    mimeType: MIME.xlsx,
    createdAt: daysAgo(12),
  });

  await createFile({
    name: "团队周报 2026-11-28.md",
    ownerId: demo.id,
    content: markdown("团队周报 2026-11-28", [
      {
        heading: "本周进展",
        body: "- 完成团队空间成员权限梳理\n- 上线分片上传重试与断点续传优化\n- 修复分享页在窄屏下的布局问题",
      },
      {
        heading: "下周计划",
        body: "- 推进 OnlyOffice 在线编辑联调\n- 补充回收站批量恢复\n- 完成季度容量评估",
      },
    ]),
    mimeType: MIME.md,
    createdAt: daysAgo(2),
    lastAccessedAt: daysAgo(1),
  });

  await createFile({
    name: "设计素材包.zip",
    ownerId: demo.id,
    content: await zipEntries([
      ["README.txt", "VaultCabin 品牌设计素材包\n包含主视觉、图标与配色说明。"],
      [
        "brand-visual.png",
        await makePng({
          title: "Brand Visual",
          subtitle: "VaultCabin design assets",
          from: "#0f172a",
          to: "#2563eb",
        }),
      ],
    ]),
    mimeType: MIME.zip,
    createdAt: daysAgo(9),
  });

  await createFile({
    name: "产品发布计划 2026.docx",
    ownerId: demo.id,
    content: await makeDocx("VaultCabin 产品发布计划 2026", [
      "发布节奏：每季度一个功能版本，每月一个维护版本。",
      "重点方向：在线编辑、检索、团队空间权限与审计。",
      "本文件为演示数据，仅用于界面截图。",
    ]),
    mimeType: MIME.docx,
    createdAt: daysAgo(8),
    lastAccessedAt: daysAgo(2),
  });

  await createFile({
    name: "项目排期总表.xlsx",
    ownerId: demo.id,
    content: await makeXlsx([
      {
        name: "项目排期",
        columns: ["项目", "阶段", "开始日期", "结束日期", "负责人"],
        rows: [
          ["VaultCabin v1.5.0", "开发", "2026-11-15", "2026-12-10", "陈亮"],
          ["VaultCabin v1.5.0", "测试", "2026-12-11", "2026-12-18", "王敏"],
          ["云帆科技私有化", "实施", "2026-12-01", "2026-12-15", "林晓"],
          ["品牌视觉升级", "设计", "2026-11-20", "2026-12-05", "王敏"],
        ],
      },
    ]),
    mimeType: MIME.xlsx,
    createdAt: daysAgo(7),
  });

  await createFile({
    name: "客户拜访记录.xlsx",
    ownerId: demo.id,
    content: await makeXlsx([
      {
        name: "拜访记录",
        columns: ["客户", "拜访日期", "对接人", "结论"],
        rows: [
          ["云帆科技", "2026-11-18", "张经理", "确认扩容与版本升级计划"],
          ["星澜数据", "2026-11-22", "周工", "等待安全评估结果"],
          ["明川设计", "2026-11-26", "李总", "意向明确，准备试用环境"],
        ],
      },
    ]),
    mimeType: MIME.xlsx,
    createdAt: daysAgo(6),
  });

  await createFile({
    name: "团队通讯录.xlsx",
    ownerId: demo.id,
    content: await makeXlsx([
      {
        name: "通讯录",
        columns: ["姓名", "部门", "角色", "邮箱"],
        rows: [
          ["林晓", "产品", "管理员", "demo@vaultcabin.local"],
          ["陈亮", "研发", "编辑者", "liang.chen@vaultcabin.local"],
          ["王敏", "设计", "只读", "wang.min@vaultcabin.local"],
        ],
      },
    ]),
    mimeType: MIME.xlsx,
    createdAt: daysAgo(5),
  });

  await createFile({
    name: "品牌手册 2026.pdf",
    ownerId: demo.id,
    content: makePdf("VaultCabin Brand Book 2026", [
      "Brand positioning",
      "Logo usage",
      "Color palette",
      "Product screenshots",
    ]),
    mimeType: MIME.pdf,
    createdAt: daysAgo(4),
  });

  await createFile({
    name: "新员工上手指南.md",
    ownerId: demo.id,
    folderId: training.id,
    content: markdown("新员工上手指南", [
      {
        heading: "账号与权限",
        body: "使用管理员分配的账号登录，首次登录后修改密码。",
      },
      {
        heading: "常用操作",
        body: "- 上传文件与新建文件夹\n- 收藏常用目录\n- 通过团队空间协作\n- 在设置中绑定企业微信",
      },
    ]),
    mimeType: MIME.md,
    createdAt: daysAgo(12),
  });

  await createFile({
    name: "权限配置演示.png",
    ownerId: demo.id,
    folderId: training.id,
    content: await makePng({
      title: "Permissions",
      subtitle: "Space roles walkthrough",
      from: "#0f766e",
      to: "#0ea5e9",
    }),
    mimeType: MIME.png,
    createdAt: daysAgo(11),
  });

  await createFile({
    name: "渠道合作清单.xlsx",
    ownerId: demo.id,
    folderId: marketing.id,
    content: await makeXlsx([
      {
        name: "渠道合作",
        columns: ["伙伴", "区域", "合作类型", "状态"],
        rows: [
          ["智联云服", "华南", "实施伙伴", "合作中"],
          ["北辰信息", "华北", "渠道代理", "洽谈中"],
          ["海川软件", "华东", "实施伙伴", "已签约"],
        ],
      },
    ]),
    mimeType: MIME.xlsx,
    createdAt: daysAgo(9),
  });

  await createFile({
    name: "VaultCabin 产品介绍.md",
    ownerId: demo.id,
    folderId: product.id,
    content: markdown("VaultCabin 产品介绍", [
      {
        heading: "产品定位",
        body: "面向内网私有部署的文件管理平台，把文件、团队空间、分享和审计放进可控的基础设施。",
      },
      {
        heading: "核心能力",
        body: "- 分片上传与断点续传\n- 内容寻址去重与秒传\n- 版本历史与回收站\n- 提取码、有效期和下载次数可控分享\n- 团队空间与成员角色",
      },
    ]),
    mimeType: MIME.md,
    createdAt: daysAgo(44),
  });

  await createFile({
    name: "竞品分析 2026Q4.md",
    ownerId: demo.id,
    folderId: product.id,
    content: markdown("竞品分析 2026Q4", [
      {
        heading: "市场观察",
        body: "私有化文件平台的需求从「能存」转向「可管、可审计、可集成」，团队空间和细粒度权限成为标配。",
      },
      {
        heading: "差异点",
        body: "- 内容寻址去重降低重复文件占用\n- 分享与审计链路完整\n- 支持 LDAP、企业微信与统一认证",
      },
    ]),
    mimeType: MIME.md,
    createdAt: daysAgo(25),
  });

  await createFile({
    name: "产品路线图 Q4.png",
    ownerId: demo.id,
    folderId: roadmapFolder.id,
    content: await makePng({
      title: "Q4 Roadmap",
      subtitle: "Product plan 2026",
      from: "#1d4ed8",
      to: "#0ea5e9",
    }),
    mimeType: MIME.png,
    createdAt: daysAgo(39),
  });

  await createFile({
    name: "版本规划.xlsx",
    ownerId: demo.id,
    folderId: roadmapFolder.id,
    content: await makeXlsx([
      {
        name: "版本规划",
        columns: ["版本", "主题", "负责人", "计划发布", "状态"],
        rows: [
          ["v1.4.0", "团队空间权限", "林晓", "2026-11-15", "已发布"],
          ["v1.5.0", "在线编辑与版本回滚", "陈亮", "2026-12-20", "开发中"],
          ["v1.6.0", "检索与标签", "王敏", "2027-01-25", "规划中"],
        ],
      },
    ]),
    mimeType: MIME.xlsx,
    createdAt: daysAgo(39),
  });

  const homeVisual = await createFile({
    name: "首页视觉稿.png",
    ownerId: demo.id,
    folderId: design.id,
    content: await makePng({
      title: "VaultCabin",
      subtitle: "Home page visual",
      from: "#2563eb",
      to: "#7c3aed",
    }),
    mimeType: MIME.png,
    createdAt: daysAgo(34),
    lastAccessedAt: daysAgo(0, 5),
  });

  await createFile({
    name: "登录页改版.png",
    ownerId: demo.id,
    folderId: design.id,
    content: await makePng({
      title: "Sign in",
      subtitle: "Login page redesign",
      from: "#0f172a",
      to: "#334155",
    }),
    mimeType: MIME.png,
    createdAt: daysAgo(33),
  });

  await createFile({
    name: "品牌色彩规范.md",
    ownerId: demo.id,
    folderId: brandFolder.id,
    content: markdown("品牌色彩规范", [
      {
        heading: "主色",
        body: "Primary `#2563EB`，用于主按钮、选中态和链接。",
      },
      {
        heading: "辅助色",
        body: "Hover `#1D4ED8`，浅色背景 `#F8FAFC`，深色背景 `#0B1220`。",
      },
    ]),
    mimeType: MIME.md,
    createdAt: daysAgo(31),
  });

  await createFile({
    name: "Logo 组合.png",
    ownerId: demo.id,
    folderId: brandFolder.id,
    content: await makePng({
      title: "VaultCabin",
      subtitle: "Logo lockup",
      from: "#111827",
      to: "#1d4ed8",
    }),
    mimeType: MIME.png,
    createdAt: daysAgo(31),
  });

  await createFile({
    name: "客户合同 - 云帆科技.docx",
    ownerId: demo.id,
    folderId: contracts.id,
    content: await makeDocx("VaultCabin 私有化部署服务合同", [
      "甲方：云帆科技有限公司",
      "乙方：VaultCabin 项目组",
      "服务内容：私有化文件管理平台部署、账号接入与运维支持。",
      "合同期限：2026-01-01 至 2026-12-31。",
      "本文件为演示数据，仅用于界面截图。",
    ]),
    mimeType: MIME.docx,
    createdAt: daysAgo(28),
  });

  await createFile({
    name: "客户清单.xlsx",
    ownerId: demo.id,
    folderId: contracts.id,
    content: await makeXlsx([
      {
        name: "客户清单",
        columns: ["客户", "行业", "部署方式", "负责人", "状态"],
        rows: [
          ["云帆科技", "制造", "私有化", "林晓", "已交付"],
          ["星澜数据", "软件", "私有化", "陈亮", "实施中"],
          ["明川设计", "设计", "私有化", "王敏", "已签约"],
          ["远望医疗", "医疗", "私有化", "林晓", "跟进中"],
        ],
      },
    ]),
    mimeType: MIME.xlsx,
    createdAt: daysAgo(27),
  });

  await createFile({
    name: "项目验收报告.docx",
    ownerId: demo.id,
    folderId: contracts.id,
    content: await makeDocx("云帆科技私有化部署验收报告", [
      "验收范围：账号认证、文件管理、团队空间、分享与审计。",
      "验收结果：功能与性能均满足合同约定。",
      "遗留事项：仅保留日常运维与容量巡检。",
      "本文件为演示数据，仅用于界面截图。",
    ]),
    mimeType: MIME.docx,
    createdAt: daysAgo(26),
  });

  await createFile({
    name: "会议纪要 - 产品评审 0918.md",
    ownerId: demo.id,
    folderId: meetings.id,
    content: markdown("会议纪要 - 产品评审 0918", [
      {
        heading: "结论",
        body: "确认 v1.5.0 聚焦在线编辑、版本回滚和团队空间权限细化。",
      },
      {
        heading: "待办",
        body: "- 陈亮：完成 OnlyOffice 回调联调\n- 王敏：补充版本对比交互稿\n- 林晓：梳理发布检查清单",
      },
    ]),
    mimeType: MIME.md,
    createdAt: daysAgo(18),
  });

  await createFile({
    name: "会议纪要 - 技术方案评审.md",
    ownerId: demo.id,
    folderId: meetings.id,
    content: markdown("会议纪要 - 技术方案评审", [
      {
        heading: "存储",
        body: "继续使用本地内容寻址存储，保留 MinIO/S3 适配接口。",
      },
      {
        heading: "安全",
        body: "分享提取码使用 bcrypt 哈希；审计日志不记录敏感字段。",
      },
    ]),
    mimeType: MIME.md,
    createdAt: daysAgo(13),
  });

  await createFile({
    name: "周会记录 2026-11-20.md",
    ownerId: demo.id,
    folderId: meetings.id,
    content: markdown("周会记录 2026-11-20", [
      {
        heading: "本周完成",
        body: "- 完成团队空间成员批量导入\n- 修复大文件上传中断后的续传问题",
      },
      {
        heading: "风险",
        body: "Office 预览在部分旧版浏览器上的兼容性仍需验证。",
      },
    ]),
    mimeType: MIME.md,
    createdAt: daysAgo(7),
  });

  const releaseNotes = await createFile({
    name: "v1.4.0 发布记录.md",
    ownerId: demo.id,
    folderId: archive.id,
    content: markdown("v1.4.0 发布记录", [
      {
        heading: "新增",
        body: "- 团队空间成员角色管理\n- 回收站批量恢复\n- 分享下载通知",
      },
      {
        heading: "修复",
        body: "- 修复文件夹移动后分享链接失效的问题\n- 修复窄屏下文件列表错位",
      },
    ]),
    mimeType: MIME.md,
    createdAt: daysAgo(10),
    versions: [
      {
        content: markdown("v1.4.0 发布记录（草稿）", [
          { heading: "待确认", body: "- 成员角色\n- 回收站恢复\n- 分享通知" },
        ]),
        createdAt: daysAgo(12),
      },
    ],
  });

  await createFile({
    name: "项目复盘 - 私有化交付.docx",
    ownerId: demo.id,
    folderId: archive.id,
    content: await makeDocx("私有化交付项目复盘", [
      "本次交付覆盖账号接入、文件迁移、权限梳理与审计配置。",
      "经验：提前确认网络策略与数据库备份窗口。",
      "改进：将部署检查清单固化为发布流程的一部分。",
      "本文件为演示数据，仅用于界面截图。",
    ]),
    mimeType: MIME.docx,
    createdAt: daysAgo(11),
  });

  await createFile({
    name: "交付清单.txt",
    ownerId: demo.id,
    folderId: archive.id,
    content: text(
      "VaultCabin 私有化交付清单\n1. 数据库初始化\n2. 反向代理与 HTTPS\n3. 管理员账号与认证配置\n4. 存储目录与备份策略\n5. 验收与培训",
    ),
    mimeType: MIME.txt,
    createdAt: daysAgo(11),
  });

  await createFile({
    name: "废弃草稿.md",
    ownerId: demo.id,
    content: markdown("废弃草稿", [{ heading: "说明", body: "这是一份已删除的演示草稿。" }]),
    mimeType: MIME.md,
    createdAt: daysAgo(5),
  }).then((file) =>
    prisma.file.update({ where: { id: file.id }, data: { deletedAt: daysAgo(3) } }),
  );

  const oldRequirement = await createFile({
    name: "旧版需求.md",
    ownerId: demo.id,
    folderId: oldFolder.id,
    content: markdown("旧版需求", [{ heading: "说明", body: "旧版本需求文档，已随文件夹一起删除。" }]),
    mimeType: MIME.md,
    createdAt: daysAgo(60),
  });
  await prisma.file.update({
    where: { id: oldRequirement.id },
    data: { deletedAt: daysAgo(3), trashedFromFolderId: oldFolder.id },
  });

  const space = await createSpace({
    name: "产品研发中心",
    ownerId: demo.id,
    createdAt: daysAgo(22),
    members: [
      { userId: demo.id, role: "admin" },
      { userId: chen.id, role: "editor" },
      { userId: wang.id, role: "viewer" },
    ],
  });

  const requirementsFolder = await createFolder({
    name: "需求文档",
    ownerId: demo.id,
    spaceId: space.id,
    createdAt: daysAgo(21),
  });
  const apiFolder = await createFolder({
    name: "接口设计",
    ownerId: demo.id,
    spaceId: space.id,
    createdAt: daysAgo(20),
  });
  const releaseFolder = await createFolder({
    name: "发布记录",
    ownerId: demo.id,
    spaceId: space.id,
    createdAt: daysAgo(19),
  });

  const requirementFile = await createFile({
    name: "需求规格说明书 v2.1.md",
    ownerId: demo.id,
    spaceId: space.id,
    folderId: requirementsFolder.id,
    content: markdown("需求规格说明书 v2.1", [
      {
        heading: "目标",
        body: "支持团队空间内的文件协作、版本追溯与细粒度权限控制。",
      },
      {
        heading: "范围",
        body: "- 空间成员与角色\n- 文件版本与回滚\n- 空间回收站\n- 操作审计",
      },
    ]),
    mimeType: MIME.md,
    createdAt: daysAgo(18),
    lastAccessedAt: daysAgo(0, 8),
    versions: [
      {
        content: markdown("需求规格说明书 v1.0", [
          { heading: "目标", body: "支持团队空间基础的成员与文件管理。" },
        ]),
        createdAt: daysAgo(21),
      },
      {
        content: markdown("需求规格说明书 v2.0", [
          { heading: "目标", body: "补充版本历史、回收站与审计要求。" },
        ]),
        createdAt: daysAgo(20),
      },
    ],
  });

  await createFile({
    name: "用户故事地图.xlsx",
    ownerId: demo.id,
    spaceId: space.id,
    folderId: requirementsFolder.id,
    content: await makeXlsx([
      {
        name: "用户故事",
        columns: ["角色", "场景", "优先级", "状态"],
        rows: [
          ["空间管理员", "邀请成员并设置角色", "P0", "已完成"],
          ["空间编辑者", "上传新版本并回滚", "P0", "开发中"],
          ["空间只读", "预览与下载文件", "P1", "已完成"],
          ["空间管理员", "查看空间审计记录", "P2", "规划中"],
        ],
      },
    ]),
    mimeType: MIME.xlsx,
    createdAt: daysAgo(17),
  });

  await createFile({
    name: "API 接口设计.md",
    ownerId: demo.id,
    spaceId: space.id,
    folderId: apiFolder.id,
    content: markdown("API 接口设计", [
      {
        heading: "空间",
        body: "`GET /api/spaces` 获取空间列表；`POST /api/spaces` 创建空间。",
      },
      {
        heading: "成员",
        body: "`GET /api/spaces/:id/members` 获取成员；`POST /api/spaces/:id/members` 添加成员。",
      },
    ]),
    mimeType: MIME.md,
    createdAt: daysAgo(16),
  });

  await createFile({
    name: "v1.5.0 发布记录.md",
    ownerId: demo.id,
    spaceId: space.id,
    folderId: releaseFolder.id,
    content: markdown("v1.5.0 发布记录", [
      {
        heading: "新增",
        body: "- 在线编辑与版本回滚\n- 空间成员角色细化\n- 分享下载通知",
      },
      {
        heading: "升级提示",
        body: "升级前备份数据库与 storage 目录，首次启动后执行一次数据库初始化。",
      },
    ]),
    mimeType: MIME.md,
    createdAt: daysAgo(6),
  });

  await createFile({
    name: "架构评审.png",
    ownerId: demo.id,
    spaceId: space.id,
    folderId: releaseFolder.id,
    content: await makePng({
      title: "Architecture",
      subtitle: "Storage and auth review",
      from: "#0f766e",
      to: "#2563eb",
    }),
    mimeType: MIME.png,
    createdAt: daysAgo(15),
  });

  const market = await createSpace({
    name: "市场资料库",
    ownerId: demo.id,
    createdAt: daysAgo(14),
    members: [
      { userId: demo.id, role: "admin" },
      { userId: wang.id, role: "editor" },
      { userId: chen.id, role: "viewer" },
    ],
  });

  const campaignFolder = await createFolder({
    name: "活动素材",
    ownerId: demo.id,
    spaceId: market.id,
    createdAt: daysAgo(13),
  });
  const materialFolder = await createFolder({
    name: "宣传物料",
    ownerId: demo.id,
    spaceId: market.id,
    createdAt: daysAgo(12),
  });

  await createFile({
    name: "2026 品牌手册.pdf",
    ownerId: demo.id,
    spaceId: market.id,
    content: makePdf("VaultCabin Brand Book 2026", [
      "Logo usage",
      "Color palette",
      "Typography",
      "Product screenshots",
    ]),
    mimeType: MIME.pdf,
    createdAt: daysAgo(12),
  });

  await createFile({
    name: "双十一主视觉.png",
    ownerId: demo.id,
    spaceId: market.id,
    folderId: campaignFolder.id,
    content: await makePng({
      title: "Campaign 11.11",
      subtitle: "Marketing key visual",
      from: "#be123c",
      to: "#f97316",
    }),
    mimeType: MIME.png,
    createdAt: daysAgo(9),
  });

  await createFile({
    name: "产品折页.docx",
    ownerId: demo.id,
    spaceId: market.id,
    folderId: materialFolder.id,
    content: await makeDocx("VaultCabin 产品折页", [
      "私有部署，数据留在自己的基础设施内。",
      "分片上传、内容去重、版本历史与可控分享。",
      "本文件为演示数据，仅用于界面截图。",
    ]),
    mimeType: MIME.docx,
    createdAt: daysAgo(8),
  });

  for (const [spaceId, total] of spaceUsedBytes) {
    await prisma.space.update({ where: { id: spaceId }, data: { usedBytes: total } });
  }
  await prisma.user.update({ where: { id: demo.id }, data: { usedBytes } });

  await prisma.favorite.createMany({
    data: [
      { userId: demo.id, fileId: whitePaper.id },
      { userId: demo.id, fileId: homeVisual.id },
      { userId: demo.id, fileId: requirementFile.id },
      { userId: demo.id, folderId: design.id },
    ],
    skipDuplicates: true,
  });

  await prisma.notification.createMany({
    data: [
      {
        userId: demo.id,
        type: "share.download",
        title: "分享被下载",
        body: "「VaultCabin 产品白皮书.pdf」的分享链接被访问 3 次",
        link: "/shares",
        read: false,
        createdAt: daysAgo(0, 1),
      },
      {
        userId: demo.id,
        type: "system",
        title: "v1.5.0 发布准备",
        body: "在线编辑与版本回滚已进入联调阶段，请关注发布检查清单",
        link: "/spaces",
        read: false,
        createdAt: daysAgo(1),
      },
      {
        userId: demo.id,
        type: "quota.warning",
        title: "存储空间提醒",
        body: "当前已使用 2.6 GB，剩余空间充足",
        link: "/settings",
        read: true,
        createdAt: daysAgo(4),
      },
      {
        userId: demo.id,
        type: "system",
        title: "欢迎使用 VaultCabin",
        body: "演示数据已准备完成，可以从「我的文件」开始浏览",
        link: "/",
        read: true,
        createdAt: daysAgo(7),
      },
    ],
  });

  await prisma.auditLog.createMany({
    data: [
      ["auth.login", "user", demo.id, daysAgo(0, 1), { method: "password" }],
      ["file.upload", "file", whitePaper.id, daysAgo(0, 2), { name: whitePaper.name }],
      ["file.download", "file", releaseNotes.id, daysAgo(1), { name: releaseNotes.name }],
      ["share.create", "share", null, daysAgo(1, 3), { kind: "file", fileName: whitePaper.name }],
      ["folder.create", "folder", product.id, daysAgo(2), { name: product.name }],
      ["file.version.create", "file", releaseNotes.id, daysAgo(2, 4), { version: 2 }],
      ["admin.user.create", "user", chen.id, daysAgo(3), { role: "user" }],
      ["admin.user.update", "space", space.id, daysAgo(3, 2), { member: "陈亮", role: "editor" }],
      ["trash.restore", "file", oldRequirement.id, daysAgo(4), { name: oldRequirement.name }],
      ["file.delete", "file", oldRequirement.id, daysAgo(5), { name: oldRequirement.name }],
    ].map(([action, resourceType, resourceId, createdAt, metadata]) => ({
      userId: demo.id,
      action,
      resourceType,
      resourceId,
      ip: "192.168.1.24",
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0",
      metadata: JSON.stringify(metadata),
      createdAt,
    })),
  });

  console.log(`\n演示数据完成：`);
  console.log(`  账号：${DEMO_EMAIL}`);
  console.log(`  密码：${DEMO_PASSWORD}`);
  console.log(`  个人文件：${await prisma.file.count({ where: { ownerId: demo.id } })} 个`);
  console.log(`  团队空间：2 个（产品研发中心、市场资料库）`);
  console.log(`  已用空间：${(usedBytes / 1024 / 1024).toFixed(2)} MB`);
  console.log(`\n正在创建演示分享...`);
  await createShares({
    whitePaper,
    designFolder: design,
    requirementFile,
  });
  console.log(`\n访问：${BASE_URL}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
