<div align="center">

<h1>VaultCabin</h1>

<p><b>私有部署文件平台</b> — 文件 · 团队空间 · 分享 · 预览 · 编辑 · 审计</p>

<p><b>简体中文</b> · <a href="README.en.md">English</a></p>

文件散落在共享盘、聊天工具和个人电脑里，版本、权限和分享链接都很难追踪。  
VaultCabin 把它们收进一套自托管系统：Next.js 全栈控制台 + PostgreSQL + 内容寻址存储。  
可以本地启动，也可以用 Docker 部署；文件、数据库和分享记录都在自己的基础设施内。

<p>
  <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-16-000000?logo=next.js&logoColor=white&labelColor=1f2937" alt="Next.js 16"></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white&labelColor=1f2937" alt="React 19"></a>
  <a href="https://www.postgresql.org/"><img src="https://img.shields.io/badge/PostgreSQL-16+-4169E1?logo=postgresql&logoColor=white&labelColor=1f2937" alt="PostgreSQL"></a>
  <a href="https://www.prisma.io/"><img src="https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white&labelColor=1f2937" alt="Prisma 6"></a>
  <a href="deploy/"><img src="https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white&labelColor=1f2937" alt="Docker"></a>
</p>

<p>
  <b><a href="#项目预览">项目预览</a></b> ·
  <a href="#它做什么">它做什么</a> ·
  <a href="#怎么工作">怎么工作</a> ·
  <a href="#技术栈">技术栈</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#部署">部署</a> ·
  <a href="#权限模型">权限</a> ·
  <a href="#数据与安全">安全</a> ·
  <a href="#常见问题">常见问题</a> ·
  <a href="#项目结构">项目结构</a>
</p>

</div>

---

VaultCabin 面向内网私有部署，目标不是做一个公开网盘，而是把文件管理、分享和审计放进可控的基础设施里。默认不开放注册，账号由管理员创建或通过内部认证接入。

## 项目预览

以下截图来自本地演示数据环境，实际部署以当前配置为准。

### 登录

![登录页](.github/images/login.png)

支持本地账号、AD/LDAP、企业微信直连或统一认证中心扫码登录；登录页会根据当前启用的认证方式动态展示入口。

### 文件与团队空间

<table>
  <tr>
    <td width="50%"><img src=".github/images/my-files.png" alt="我的文件" /></td>
    <td width="50%"><img src=".github/images/team-spaces.png" alt="团队空间" /></td>
  </tr>
  <tr>
    <td align="center"><sub>我的文件：列表/网格视图、搜索、排序、拖拽上传与批量操作</sub></td>
    <td align="center"><sub>团队空间：按角色隔离文件、分享与回收站</sub></td>
  </tr>
</table>

### 收藏与最近访问

<table>
  <tr>
    <td width="50%"><img src=".github/images/favorites.png" alt="收藏" /></td>
    <td width="50%"><img src=".github/images/recent.png" alt="最近访问" /></td>
  </tr>
  <tr>
    <td align="center"><sub>收藏：集中查看文件与文件夹，并显示所属空间</sub></td>
    <td align="center"><sub>最近访问：按时间倒序展示预览与下载记录</sub></td>
  </tr>
</table>

### 分享与预览

<table>
  <tr>
    <td width="50%"><img src=".github/images/my-shares.png" alt="分享管理" /></td>
    <td width="50%"><img src=".github/images/public-share.png" alt="公开分享页" /></td>
  </tr>
  <tr>
    <td align="center"><sub>分享管理：个人分享与团队空间分享、提取码、有效期和下载次数</sub></td>
    <td align="center"><sub>公开分享页：浏览文件夹、预览并下载文件</sub></td>
  </tr>
</table>

分享链接支持提取码、有效期和下载次数限制；删除文件或移除空间成员时会同步撤销相关分享，限次分享的内联预览也计入下载次数。公开分享页可直接浏览文件夹、预览文件并下载。Markdown、图片、PDF、Office 文件均可在浏览器内预览。

### 回收站与设置

<table>
  <tr>
    <td width="50%"><img src=".github/images/trash.png" alt="回收站" /></td>
    <td width="50%"><img src=".github/images/settings.png" alt="设置" /></td>
  </tr>
  <tr>
    <td align="center"><sub>回收站：按空间隔离，支持恢复与永久删除</sub></td>
    <td align="center"><sub>设置：外观、账号信息、邮箱与存储用量</sub></td>
  </tr>
</table>

### 管理后台

![管理后台概览](.github/images/admin-overview.png)

提供用户与配额、团队空间管理、最近 7 天分享访问/下载趋势、操作审计和认证配置。所有管理操作受管理员角色保护。

> 截图使用本地演示数据生成；仓库不包含演示账号、真实主机名或客户数据。

## 它做什么

- **文件管理** — 多级文件夹、重命名、移动、搜索、类型筛选、列表/网格视图、拖拽上传、批量操作、收藏和最近访问。
- **大文件传输** — 5 MB 分片、并发上传、断点续传、SHA-256 秒传和内容寻址去重；上传队列刷新后可恢复，秒传仅对已拥有该内容的用户生效，相同内容不会重复占用磁盘。
- **版本历史** — 上传新版本、在线编辑保存和 OnlyOffice 回写都会保留历史版本，可按版本回滚。
- **团队空间** — 仅管理员可创建空间并分配独立容量；支持重命名、成员邀请、拥有者/管理员/可编辑/只读四级角色；空间文件、分享和回收站相互隔离；支持将某个团队空间设为进入「我的文件」时的默认空间，空间失效后自动回到个人空间；邀请成员后，被邀请人会在通知中心收到站内提醒。
- **分享** — 文件/文件夹分享、4-16 位提取码、有效期、下载次数限制、取消分享；分享管理区分「我的分享」与「团队空间」，空间拥有者/管理员可查看并取消空间内成员创建的分享；记录分享访问和实际下载。
- **预览** — 图片、视频、音频、PDF、Markdown、代码与 Office 文件；Markdown 支持 H1-H6、emoji 短码、公式、代码高亮和源码切换；PDF/图片支持界面内最大化。
- **在线编辑** — 文本、Markdown、代码、JSON、CSV 等文本文件可直接编辑并保存为新版本；Markdown 提供左右分栏、同步滚动和格式工具栏。
- **Office** — 浏览器端可预览 DOCX/XLS/XLSX/PPTX；部署 OnlyOffice 后支持 DOC/DOCX/XLS/XLSX/PPT/PPTX 高保真预览和在线编辑。
- **账号与认证** — 用户名/邮箱登录、邮箱修改、AD/LDAP、企业微信直连或统一认证中心、SMTP 找回密码；登录会话空闲 12 小时过期（可通过 `SESSION_TTL_HOURS` 调整），禁用用户和改密会立即失效。
- **管理后台** — 用户与配额、团队空间创建与容量分配、角色与状态、操作审计、认证配置、分享趋势和存储概览。
- **回收站** — 软删除、原位置恢复、永久删除、清空；永久删除会释放 Blob 引用和所在作用域（个人或团队空间）配额。

它不是自动备份工具，也不是内容协作平台：VaultCabin 负责“文件 + 权限 + 分享 + 审计”，不做网络扫描、终端监控或多人实时协同编辑。

同一批文件，放在共享盘和 VaultCabin 里的差别：

| 场景 | 共享盘 / 聊天工具 | 用 VaultCabin |
| --- | --- | --- |
| 谁改的 | 很难追踪 | 操作审计记录用户、IP、资源和时间 |
| 分享 | 链接和提取码混在聊天记录 | 统一管理有效期、提取码和下载次数 |
| 大文件 | 传一半失败只能重来 | 分片续传与秒传 |
| 版本 | 文件名后缀区分 | 文件版本历史，可回滚 |
| 团队权限 | 文件夹权限一把梭 | 空间四级角色，逐资源校验 |
| 空间占用 | 相同文件反复存 | 内容去重，按逻辑文件计配额 |

## 怎么工作

```text
                浏览器
                  │ HTTPS
                  ▼
        ┌─────────────────────┐
        │  Nginx / 反向代理     │
        │  Next.js App Router  │
        └──────────┬──────────┘
                   │
        ┌──────────┴──────────┐
        ▼                     ▼
  PostgreSQL            storage/blobs
  用户/文件/分享/审计     内容寻址文件
        │
        ▼
  可选 OnlyOffice Document Server
  （Office 高保真预览 / 在线编辑）
```

- **请求链路** — 页面和 API 都由 Next.js Route Handlers 处理；服务层统一做权限、配额、版本和审计。
- **数据来源** — PostgreSQL 保存用户、文件元数据、分享、版本、通知和审计；实际文件保存在 `STORAGE_ROOT` 下的内容寻址 Blob。
- **访问控制** — 个人资源按 `ownerId` 校验；团队空间按 `SpaceMember` 角色校验。前端隐藏入口，后端逐接口校验。
- **敏感配置** — LDAP 绑定密码、企业微信 Secret、统一认证中心应用密钥和 SMTP 密码使用 `AUTH_SECRET` 派生密钥加密存储，接口不回显。
- **外部服务** — AD/LDAP、企业微信、SMTP 和 OnlyOffice 都是可选能力；未配置时不影响本地文件管理。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 框架 | Next.js 16 App Router |
| UI | React 19、TypeScript、Tailwind CSS 4、Lucide |
| 数据 | PostgreSQL、Prisma 6 |
| 认证 | jose JWT httpOnly Cookie、bcryptjs、ldapts |
| 校验与请求 | zod、SWR |
| Markdown | react-markdown、remark-gfm、remark-emoji、remark-math、KaTeX、highlight.js |
| Office 预览 | docx-preview、Mammoth、ExcelJS、SheetJS、pptx-preview |
| Office 高保真（可选） | OnlyOffice Document Server |
| 构建与部署 | pnpm、Docker、Docker Compose、Nginx |
| 质量 | ESLint、Prettier、TypeScript |

## 快速开始

本地需要 **Node.js 20.9+**（推荐 22 LTS）和 **pnpm**，以及一个可连接的 PostgreSQL。

```bash
pnpm install

cp .env.example .env
# 修改 DB_* 与 AUTH_SECRET

pnpm db:setup   # 首次部署：创建数据库、生成 Prisma Client、同步结构、写入管理员
pnpm dev
```

打开 `http://localhost:3000`。初始管理员默认为 `admin / Admin@123`，首次登录后请立即修改密码。

> `pnpm db:setup` 只需在数据库尚未初始化时执行一次。之后的 `pnpm dev` / `pnpm build` 会在 Prisma Client 缺失或 `prisma/schema.prisma` 更新时自动生成，不需要每次手动执行 `pnpm db:generate`。
>
> 区别：`pnpm db:generate` 只生成 Prisma Client 代码；`pnpm db:setup` 是完整首次初始化，包含创建数据库、生成 Client、同步表结构和写入管理员。
>
> `pnpm db:setup` 会尝试创建数据库并同步结构；`pnpm db:reset --yes` 会清空全部数据，仅用于明确要求重新初始化的环境。

### 开发与清理脚本

`scripts/` 目录除数据库与启动脚本外，还提供可手动执行的冒烟测试：

```bash
node scripts/smoke-test.mjs          # 基础链路，需先启动应用
node scripts/smoke-test-p0p2.mjs     # 收藏、筛选、ZIP 等专项
```

开发缓存和依赖可通过 PowerShell 脚本清理，Windows 下可直接双击 `scripts/clean-vaultcabin.bat`：

```powershell
# 只预览
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/clean-vaultcabin.ps1 -DryRun

# 交互确认后清理
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/clean-vaultcabin.ps1

# 保留依赖，只清理缓存和 Prisma Client
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/clean-vaultcabin.ps1 -SkipNodeModules
```

默认清理 `.next`、`tsconfig.tsbuildinfo`、`storage/tmp` 内容、`src/generated/prisma` 和 `node_modules`。删除依赖或 Prisma Client 后，启动前执行：

```bash
pnpm install   # 仅 node_modules 被删除时需要
pnpm dev       # Prisma Client 缺失时会自动生成
```

不会删除 Blob、数据库、`.env` 或业务源码。完整说明见 [`scripts/README.md`](scripts/README.md)。

### 环境变量

| 变量 | 说明 | 默认 |
| --- | --- | --- |
| `DB_HOST` / `DB_PORT` / `DB_NAME` | PostgreSQL 连接 | — |
| `DB_USER` / `DB_PASSWORD` / `DB_SSLMODE` | PostgreSQL 账号与 SSL | — |
| `AUTH_SECRET` | JWT 与会话加密密钥，生产必须修改 | 开发占位值 |
| `SESSION_TTL_HOURS` | 登录会话空闲超时（小时），支持小数 | `12` |
| `STORAGE_ROOT` | Blob 存储根目录 | `./storage` |
| `MAX_UPLOAD_SIZE` | 单文件上限，支持 `k/m/g/t` | `5g` |
| `TRASH_RETENTION_DAYS` | 回收站保留天数 | `30` |
| `MAX_FILE_VERSIONS` | 每个文件保留历史版本数 | `20` |
| `ONLYOFFICE_URL` | 浏览器访问 OnlyOffice 的地址 | 不启用 |
| `ONLYOFFICE_INTERNAL_URL` | OnlyOffice 容器访问本应用的地址 | 不启用 |
| `ONLYOFFICE_JWT_SECRET` | OnlyOffice JWT 密钥 | 不启用 |

## 部署

只保留两种方式：**Docker Compose 部署**（推荐）与 **Release 压缩包部署**。完整的 Linux 服务器部署步骤（Release 包 + systemd + Nginx）见 [docs/Linux部署指南.md](docs/Linux部署指南.md)。源码编译直跑见上方开发章节。

### 方式一：Docker Compose 部署

`deploy/docker-compose.yml` 同时启动 VaultCabin 与 PostgreSQL，数据分别保存在 `deploy/PgSqlData`（数据库）和 `deploy/CloudData/storage`（文件）。首次部署：

```bash
cp deploy/.env.example deploy/.env
# 修改 DB_PASSWORD 与 AUTH_SECRET；使用 compose 内数据库时 DB_HOST 保持 postgres
docker compose -f deploy/docker-compose.yml up -d
```

数据库为空时初始化一次（创建数据库、同步表结构、写入初始管理员）：

```bash
docker compose -f deploy/docker-compose.yml exec vaultcabin node /app/db-init.mjs
```

也可以在 `.env` 中设置 `RUN_DB_INIT=true`，让容器首次启动时自动初始化；完成后删除该变量并重启即可。重复执行是幂等的，已存在的库和管理员会自动跳过。

如果要连接已有的 PostgreSQL，注释 `docker-compose.yml` 中的 `postgres` 服务与 `depends_on`，并把 `.env` 的 `DB_HOST` 改为实际地址。

可用环境变量：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `DB_HOST` / `DB_PORT` / `DB_NAME` | `postgres` / `5432` / `vaultcabin` | compose 内数据库连接 |
| `DB_USER` / `DB_PASSWORD` / `DB_SSLMODE` | `postgres` / `replace-me` / `disable` | 数据库账号与 SSL |
| `DATABASE_URL` | 空 | 显式连接串，设置后优先于 `DB_*` |
| `AUTH_SECRET` | 空 | JWT 与会话加密密钥，生产必须设置 |
| `SESSION_TTL_HOURS` | `12` | 登录会话空闲超时（小时），修改后重启生效 |
| `STORAGE_ROOT` | `/app/storage` | 容器内 Blob 存储目录 |
| `MAX_UPLOAD_SIZE` | `10g` | 单文件上限，支持 `k/m/g/t` |
| `RUN_DB_INIT` | `false` | 设为 `true` 时启动前执行数据库初始化 |
| `SEED_ADMIN_USERNAME` / `SEED_ADMIN_EMAIL` | `admin` / `admin@vaultcabin.local` | 初始管理员用户名与邮箱 |
| `SEED_ADMIN_PASSWORD` | `Admin@123` | 初始管理员密码，首次登录后立即修改 |
| `ONLYOFFICE_URL` / `ONLYOFFICE_INTERNAL_URL` / `ONLYOFFICE_JWT_SECRET` | 不启用 | OnlyOffice 可选配置 |

`PgSqlData` 与 `CloudData/storage` 必须一起备份。

服务管理：

```bash
docker compose -f deploy/docker-compose.yml ps
docker compose -f deploy/docker-compose.yml logs -f vaultcabin
docker compose -f deploy/docker-compose.yml restart vaultcabin
docker compose -f deploy/docker-compose.yml down
```

升级到新镜像：

```bash
docker compose -f deploy/docker-compose.yml pull
docker compose -f deploy/docker-compose.yml up -d
```

如果新版本包含不兼容的数据库结构变更，请清空目标数据库后重新执行一次初始化（`db-init`）；运行镜像只负责应用本身。v1.1.1 的 `defaultSpaceId` 字段与 v1.1.2 的 `file_access` 表、`lastModifierName` 字段都属于兼容变更，不需要清空数据库：Release 包或 Docker 部署请按 [Linux 部署指南](docs/Linux部署指南.md) 13.2、13.3.1、13.3.2 节使用 `psql` 执行 SQL，源码部署可执行 `pnpm db:push`。团队空间独立配额需要额外执行 [13.4 节](docs/Linux部署指南.md) 的 `space.quotaBytes/usedBytes` SQL 与用量回填；源码部署执行 `pnpm db:push && pnpm space:quota:recalc --apply`。

访问 `http://服务器地址:3000`。需要域名和 HTTPS 时，用 `deploy/nginx.conf` 反向代理到 `127.0.0.1:3000`。

### 方式二：Release 压缩包部署

前往 [GitHub Releases](https://github.com/zyx3721/VaultCabin/releases) 下载对应压缩包：

| 文件 | 用途 |
| --- | --- |
| `vaultcabin-<版本>.tar.gz` | x86_64 standalone 应用包，解压后直接运行 |
| `vaultcabin-<版本>-arm64.tar.gz` | arm64 standalone 应用包，解压后直接运行 |
| `vaultcabin-db-init-<版本>.tar.gz` | 数据库初始化包，首次部署执行一次 |
| `SHA256SUMS` | 校验和 |

**1. 校验下载**

```bash
VERSION=1.2.3
mkdir -p /data/vaultcabin && cd /data/vaultcabin
case "$(uname -m)" in
  aarch64|arm64) APP_PKG="vaultcabin-${VERSION}-arm64.tar.gz" ;;
  *) APP_PKG="vaultcabin-${VERSION}.tar.gz" ;;
esac
grep -E " (${APP_PKG}|vaultcabin-db-init-${VERSION}\.tar\.gz)$" SHA256SUMS | sha256sum -c -
```

**2. 解压**

```bash
mkdir -p app db-init
case "$(uname -m)" in
  aarch64|arm64) APP_PKG="vaultcabin-${VERSION}-arm64.tar.gz" ;;
  *) APP_PKG="vaultcabin-${VERSION}.tar.gz" ;;
esac
tar -xzf "$APP_PKG" -C app --strip-components=1
tar -xzf vaultcabin-db-init-${VERSION}.tar.gz -C db-init --strip-components=1
```

目录结构：

```text
/data/vaultcabin/
├── app/
│   ├── server.js              # standalone 入口
│   ├── node_modules/          # 已内置运行时依赖
│   ├── .next/                 # 服务端产物与静态资源
│   ├── public/
│   └── src/generated/prisma/  # Prisma Client 与查询引擎
└── db-init/
    ├── db-init.mjs
    ├── schema.sql
    └── .env.example
```

**3. 配置**

```bash
cd /data/vaultcabin/app
cp .env.example .env
vim .env   # 至少设置 DB_* 与 AUTH_SECRET；DB_HOST 填实际数据库地址（如 127.0.0.1）
```

**4. 首次初始化数据库**

初始化脚本可以复用应用目录的 `.env`：

```bash
DB_INIT_ENV=/data/vaultcabin/app/.env node /data/vaultcabin/db-init/db-init.mjs
```

脚本会创建数据库、同步表结构并写入初始管理员；已初始化时自动跳过。默认管理员为 `admin / Admin@123`，可通过 `SEED_ADMIN_*` 覆盖，登录后请立即修改密码。

**5. 启动**

```bash
cd /data/vaultcabin/app
HOSTNAME=0.0.0.0 PORT=3000 node server.js
```

需要常驻时交给 systemd：

```ini
# /etc/systemd/system/vaultcabin.service
[Unit]
Description=VaultCabin
After=network.target

[Service]
Type=simple
WorkingDirectory=/data/vaultcabin/app
Environment=HOSTNAME=0.0.0.0
Environment=PORT=3000
ExecStart=/usr/bin/node server.js
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
systemctl daemon-reload && systemctl enable --now vaultcabin
```

**6. 访问**

控制台 `http://服务器地址:3000`，健康检查 `GET /api/health`。需要域名和 HTTPS 时，用 `deploy/nginx.conf` 反向代理到 `127.0.0.1:3000`。

### Office 高保真预览与在线编辑（可选）

浏览器端已内置 Office 基础预览；如需旧版 DOC/PPT、完整 Word 文本框/艺术字、Excel 样式和 Office 在线编辑，可启用 OnlyOffice：

```bash
# .env
ONLYOFFICE_URL=http://localhost:8080
ONLYOFFICE_INTERNAL_URL=http://host.docker.internal:3000
ONLYOFFICE_JWT_SECRET=请替换为随机长密钥

pnpm onlyoffice:up
```

OnlyOffice 需要 Docker 和额外内存；未启用时自动回退浏览器端预览。服务器部署、Nginx 反向代理（含同域名 `/onlyoffice/` 子路径）见 [OnlyOffice 部署配置指南](docs/OnlyOffice部署配置指南.md)。

## 权限模型

| 身份 | 权限 |
| --- | --- |
| 个人空间 | 只能访问 `ownerId` 为自己的文件 |
| 空间拥有者 | 空间全部操作、成员管理、空间回收站 |
| 空间管理员 | 空间文件与成员管理 |
| 空间编辑者 | 上传、编辑、移动、删除，不可管理成员 |
| 空间只读 | 浏览、预览、下载，不可写入 |
| 管理员 | 管理后台、用户与配额、审计、认证配置 |

所有资源接口在服务层校验作用域；前端隐藏无权入口只是体验优化。

## 数据与安全

- 密码使用 bcrypt 哈希；JWT 使用 httpOnly、SameSite=Lax Cookie。
- 分享提取码 bcrypt 哈希；分享访问 JWT 有效期 1 天。
- 审计记录操作者、IP、UA、资源、时间与必要元数据，不记录密码/令牌/提取码。
- 上传大小、分片序号、MIME 与 Range 请求都有边界校验。
- 未知类型强制下载，并设置 `X-Content-Type-Options: nosniff`。
- 生产必须修改 `AUTH_SECRET`、启用 HTTPS、限制数据库和 `storage/` 目录权限，并做异地备份。

## API

除公开分享和登录相关接口外，所有 API 都要求登录 Cookie。主要分组：

- `/api/auth/*`：登录、会话续期、邮箱、密码、企业微信、统一认证中心
- `/api/files/*`、`/api/folders/*`：文件、文件夹、版本（列表、回滚、历史版本下载/删除，按 `MAX_FILE_VERSIONS` 自动清理最旧版本）、预览、下载、内容编辑；新建文件夹支持在名称中通过 `/` 或 `\` 指定多级路径
- `/api/uploads/*`：分片上传初始化、分片、完成与取消
- `/api/share/*`、`/api/shares/*`：公开分享与分享管理（`GET /api/shares` 与空间分享列表支持 `page/pageSize` 分页并返回访问量、最近访问时间；`PATCH /api/shares/:id` 可续期、调整下载上限、重置次数或重新生成提取码；`DELETE /api/shares/:id` 允许创建者、所属空间拥有者/管理员或系统管理员取消）
- `/api/spaces/*`：团队空间与成员（普通用户不可创建空间；`GET /api/spaces` 同时返回有权访问的空间列表、容量用量与当前用户默认空间；成员列表支持 `page/pageSize` 分页；`PATCH /api/spaces/default` 设置或清除默认空间，传 `null` 表示个人空间；`GET /api/spaces/:id/members/candidates?query=` 为邀请成员提供已注册用户联想；`GET /api/spaces/:id/shares` 供空间拥有者/管理员查看空间内全部分享；`POST /api/spaces/:id/leave` 供非拥有者主动退出空间；`DELETE /api/spaces/:id` 仅空间拥有者可删除，空间内文件不进入回收站）
- `/api/notifications/*`：站内通知（分享被下载、团队空间邀请等；支持单条已读/删除、全部已读、清空）
- `/api/trash/*`：回收站（`GET /api/trash` 支持 `page/pageSize` 分页并返回原路径、保留天数与清理时间；列表加载时自动清理超过 `TRASH_RETENTION_DAYS` 的内容；支持恢复、永久删除、清空与批量操作）
- `/api/admin/*`：用户与空间列表（支持 `page/pageSize/q` 分页检索）、团队空间创建与独立配额管理（`POST /api/admin/spaces`、`PATCH /api/admin/spaces/:id`）、全局分享治理（`GET /api/admin/shares` 分页检索并查看访问/下载统计）、审计（筛选、XLSX/XLS/CSV/TXT 四种格式按字段导出、按筛选条件清空）、认证配置、概览
- `/api/onlyoffice/*`：OnlyOffice 配置、文件拉取与保存回调
- `GET /api/health`：健康检查

## 数据库

PostgreSQL 是唯一结构来源，Prisma schema 位于 `prisma/schema.prisma`。主要数据域：

| 分组 | 表 |
| --- | --- |
| 用户与认证 | `User`、`ExternalIdentity`、`AuthProviderConfig`、`PasswordResetToken` |
| 文件与存储 | `File`、`Folder`、`Blob`、`FileVersion`、`UploadSession`、`FileAccess` |
| 团队空间 | `Space`、`SpaceMember` |
| 分享与通知 | `Share`、`Notification` |
| 审计与收藏 | `AuditLog`、`Favorite` |

数据库结构通过初始化建表（`pnpm db:push` / `db-init`），本项目不维护增量迁移脚本；已有数据库的升级 SQL 见 [Linux 部署指南](docs/Linux部署指南.md) 第 13 节，只有不兼容的结构变更才需要清空数据库后重新初始化，操作前备份数据库与 `storage/`。

## 常见问题

**忘记管理员密码怎么办？**

优先由另一位管理员在管理后台重置。没有其他管理员时，可通过受控数据库维护流程生成新的 bcrypt 密码哈希并更新 `User.passwordHash`，操作前先备份数据库；不建议在生产库直接执行未经验证的 SQL。

**分享提取码刷新后还要重输吗？**

不需要。验证成功后访问令牌保存在当前标签页 `sessionStorage`，有效期为 1 天；关闭标签页后需要重新输入。

**Office 预览为什么和本地 Office 不完全一样？**

浏览器端预览是轻量解析，复杂文本框、艺术字和旧版 DOC/PPT 能力有限。需要高保真时启用 OnlyOffice。

**上传大小限制在哪里改？**

`.env` 的 `MAX_UPLOAD_SIZE`，反向代理的 `client_max_body_size` 需要不小于前端分片大小。

**会话多久过期？**

登录会话空闲 12 小时过期（由 `SESSION_TTL_HOURS` 控制）；分享访问令牌 1 天；修改密码或管理员禁用账号后旧会话立即失效。

**数据怎么备份？**

备份 PostgreSQL 与 `STORAGE_ROOT`。两者必须成对备份，只备份数据库会丢失实际文件。

## 项目结构

```text
VaultCabin/
├── src/
│   ├── app/                 页面与 Route Handlers
│   │   ├── (auth)/          登录、找回密码、统一认证回调
│   │   ├── (main)/          登录后页面与后台
│   │   ├── s/[token]/       公开分享页
│   │   └── api/             后端接口
│   ├── components/          files / share / admin / settings / spaces / ui
│   ├── lib/                 API 客户端、类型、格式化
│   └── server/              auth、http、services、storage
├── prisma/                  schema 与 seed
├── deploy/                  Dockerfile、Compose、Nginx、入口脚本
├── patches/                 pnpm 依赖补丁（sharp 下载源）
├── scripts/                 数据库、冒烟测试与缓存清理脚本
├── verchanglog/             版本更新日志
├── .github/workflows/       CI/CD
├── README.md                中文说明
└── README.en.md             English
```

## 文档

| 文档 | 内容 |
| --- | --- |
| [快速开始](#快速开始) | 本地安装、数据库初始化与登录 |
| [部署](#部署) | Docker Compose、Release 压缩包与 OnlyOffice |
| [Linux 部署指南](docs/Linux部署指南.md) | Release 包、systemd、Nginx、备份与升级 |
| [OnlyOffice 部署配置指南](docs/OnlyOffice部署配置指南.md) | Document Server 部署、子域名/子路径反向代理与常见问题 |
| [核心功能逻辑说明](docs/核心功能逻辑说明.md) | 存储空间、空间治理、删除用户、复制与上传的关键规则 |
| [权限模型](#权限模型) | 个人空间、团队空间与管理员权限 |
| [数据与安全](#数据与安全) | 认证、审计、存储与备份 |
| [English README](README.en.md) | 英文版说明 |

## 版本历史

| 版本 | 发布日期 | 更新日志 |
| ---- | -------- | -------- |
| [v1.2.3](verchanglog/v1.2.3.md) | 2026-12-13 | arm64 原生发布包、更新脚本架构识别与 pnpm 版本固定 |
| [v1.2.2](verchanglog/v1.2.2.md) | 2026-12-09 | 登录会话空闲超时、`SESSION_TTL_HOURS` 配置与过期重登提示 |
| [v1.2.1](verchanglog/v1.2.1.md) | 2026-12-09 | 新建文件夹多级路径、成员邀请多选、统一分页组件与界面宽度优化 |
| [v1.2.0](verchanglog/v1.2.0.md) | 2026-12-09 | 团队空间独立配额与管理员创建、分享/回收站/版本/通知治理、审计四格式导出与界面细节优化 |
| [v1.1.2](verchanglog/v1.1.2.md) | 2026-12-08 | 最近访问按用户隔离、最后修改者列、无扩展名文本预览与用户编辑修复 |
| [v1.1.1](verchanglog/v1.1.1.md) | 2026-12-08 | 默认空间偏好、更新脚本版本识别与部署文档补充 |
| [v1.1.0](verchanglog/v1.1.0.md) | 2026-12-08 | HTTP 复制兼容、成员邀请联想与通知、团队空间分享治理 |
| [v1.0.0](verchanglog/v1.0.0.md) | 2026-12-08 | 首个公开版本（VaultCabin） |

## 致谢

感谢以下开源项目与技术社区：

- [Next.js](https://nextjs.org/) — React 全栈框架，提供 App Router 与服务端渲染
- [React](https://react.dev/) — 用户界面构建库
- [Tailwind CSS](https://tailwindcss.com/) — 原子化 CSS 框架
- [Prisma](https://www.prisma.io/) — TypeScript ORM 与数据库工具链
- [PostgreSQL](https://www.postgresql.org/) — 关系型数据库
- [react-markdown](https://github.com/remarkjs/react-markdown) — Markdown 渲染组件
- [KaTeX](https://katex.org/) — 数学公式渲染
- [highlight.js](https://highlightjs.org/) — 代码语法高亮
- [docx-preview](https://github.com/VolodymyrBaydalka/docxjs) — Word 文档浏览器预览
- [Mammoth](https://github.com/mwilliamson/mammoth.js) — DOCX 转 HTML
- [ExcelJS](https://github.com/exceljs/exceljs) — Excel 文件读写
- [SheetJS](https://sheetjs.com/) — 表格数据解析
- [pptx-preview](https://github.com/pipipi-pikachu/pptx-preview) — PowerPoint 浏览器预览
- [OnlyOffice Document Server](https://www.onlyoffice.com/)（可选）— Office 文档在线编辑与协作

## 许可证

本项目采用 [MIT License](LICENSE) 开源协议，可自由使用、复制、修改、合并、发布、分发、再许可与销售，只需在所有副本或重要部分中保留版权声明与许可声明。

## 联系方式

- **Email**：416685476@qq.com
- **GitHub Issues**：[zyx3721/VaultCabin/issues](https://github.com/zyx3721/VaultCabin/issues)
- **项目主页**：[github.com/zyx3721/VaultCabin](https://github.com/zyx3721/VaultCabin)

---

**⭐ 如果这个项目对您有帮助，欢迎 Star 支持！**