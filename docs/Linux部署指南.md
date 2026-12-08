# VaultCabin Linux 部署指南

本文档介绍在已安装 PostgreSQL 的 Linux 服务器上，使用 GitHub Release 提供的 standalone 应用包部署 VaultCabin 的完整流程。

适用版本：v1.1.2 及后续采用相同打包结构的版本。

## 1. 部署方式说明

VaultCabin 提供两种发布形态：

| 产物 | 用途 |
| --- | --- |
| `vaultcabin-<版本>.tar.gz` | standalone 应用包，解压后直接运行 |
| `vaultcabin-db-init-<版本>.tar.gz` | 数据库初始化包，首次部署执行一次 |
| Docker 镜像 | 适合不方便安装 Node.js 的环境 |

本文使用 Release 应用包配合本机 PostgreSQL 部署，不额外启动数据库容器。

## 2. 前置条件

- Linux 服务器，建议 2 核 CPU、4 GB 内存以上
- Node.js 20.9+，推荐 22 LTS
- 已安装并可用的 PostgreSQL
- 具备 `sudo` 权限
- 服务器可访问 GitHub Release 下载地址

检查 Node.js：

```bash
node -v
```

如果版本低于 20.9，请先升级 Node.js，或改用 Docker 镜像部署。

## 3. 下载并校验 Release

```bash
mkdir -p /data/vaultcabin
cd /data/vaultcabin

VERSION=1.1.2
BASE=https://github.com/zyx3721/VaultCabin/releases/download/v${VERSION}

curl -LO ${BASE}/vaultcabin-${VERSION}.tar.gz
curl -LO ${BASE}/vaultcabin-db-init-${VERSION}.tar.gz
curl -LO ${BASE}/SHA256SUMS

sha256sum -c SHA256SUMS
```

确认两个压缩包与校验和文件位于同一目录，且校验结果为 `OK`。

## 4. 解压发布包

```bash
cd /data/vaultcabin
mkdir -p app db-init data/storage

tar -xzf vaultcabin-${VERSION}.tar.gz -C app --strip-components=1
tar -xzf vaultcabin-db-init-${VERSION}.tar.gz -C db-init --strip-components=1

# 记录当前版本，供在线更新脚本识别
if [ -f app/VERSION ]; then
  cp app/VERSION VERSION
else
  echo "v1.1.2" > VERSION
fi
```

得到的目录结构：

```text
/data/vaultcabin/
├── app/
│   ├── server.js
│   ├── node_modules/
│   ├── .next/
│   ├── public/
│   ├── src/generated/prisma/
│   └── .env.example
├── db-init/
│   ├── db-init.mjs
│   ├── schema.sql
│   └── .env.example
├── VERSION
└── data/
    └── storage/
```

## 5. 配置环境变量

```bash
cd /data/vaultcabin/app
cp .env.example .env
vim .env
```

基础配置示例：

```ini
DB_HOST=127.0.0.1
DB_PORT=5432
DB_NAME=vaultcabin
DB_USER=vaultcabin
DB_PASSWORD=你的数据库密码
DB_SSLMODE=disable

AUTH_SECRET=替换为足够随机的长字符串
STORAGE_ROOT=/data/vaultcabin/data/storage
MAX_UPLOAD_SIZE=10g

SEED_ADMIN_USERNAME=admin
SEED_ADMIN_EMAIL=admin@example.com
SEED_ADMIN_PASSWORD=替换为强密码
SEED_ADMIN_NAME=系统管理员
```

生成 `AUTH_SECRET`：

```bash
openssl rand -base64 32
```

说明：

- `STORAGE_ROOT` 必须是绝对路径，并保证运行用户可读写。
- `SEED_ADMIN_*` 只在首次初始化时生效。
- 生产环境不要使用默认初始密码。
- 如 PostgreSQL 启用了 SSL，将 `DB_SSLMODE` 改为 `require` 或实际使用的模式。

创建存储目录：

```bash
mkdir -p /data/vaultcabin/data/storage
```

## 6. 初始化数据库

```bash
DB_INIT_ENV=/data/vaultcabin/app/.env \
  node /data/vaultcabin/db-init/db-init.mjs
```

脚本会依次完成：

1. 目标数据库不存在时创建数据库；
2. 目标 schema 下缺少 `User` 表时执行 `schema.sql`；
3. 写入初始管理员，已存在则跳过。

脚本是幂等的，重复执行不会重复创建管理员。

如果数据库账号没有 `CREATEDB` 权限，请先用已安装的 `psql` 创建数据库并授权，再执行初始化。例如：

```bash
sudo -u postgres psql -c "CREATE USER vaultcabin WITH PASSWORD '你的数据库密码';"
sudo -u postgres psql -c "CREATE DATABASE vaultcabin OWNER vaultcabin;"
```

初始化完成后，确认数据库中存在 `User`、`File`、`Folder`、`Share` 等表。

## 7. 试启动应用

先在前台启动，确认配置和数据库连接正常：

```bash
cd /data/vaultcabin/app
HOSTNAME=0.0.0.0 PORT=3000 node server.js
```

另开一个终端验证：

```bash
curl http://127.0.0.1:3000/api/health
```

正常返回类似：

```json
{"ok":true,"data":{"status":"ok"}}
```

浏览器访问：

```text
http://服务器IP:3000
```

使用第 5 步配置的管理员账号登录。确认可以创建文件夹、上传文件后，按 `Ctrl+C` 停止前台进程，继续配置 systemd。

## 8. 配置 systemd 常驻

创建运行用户：

```bash
sudo useradd --system --home /data/vaultcabin --shell /usr/sbin/nologin vaultcabin
```

如果用户已存在，可跳过该命令。

授权目录：

```bash
sudo chown -R vaultcabin:vaultcabin /data/vaultcabin
```

创建服务文件：

```bash
sudo vim /etc/systemd/system/vaultcabin.service
```

写入：

```ini
[Unit]
Description=VaultCabin
After=network.target postgresql.service

[Service]
Type=simple
User=vaultcabin
Group=vaultcabin
WorkingDirectory=/data/vaultcabin/app
Environment=NODE_ENV=production
Environment=HOSTNAME=0.0.0.0
Environment=PORT=3000
ExecStart=/usr/bin/node server.js
Restart=on-failure
RestartSec=5
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
```

启动并设置开机自启：

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now vaultcabin
sudo systemctl status vaultcabin
```

查看日志：

```bash
sudo journalctl -u vaultcabin -f
```

## 9. 配置 Nginx 反向代理

创建站点配置：

```bash
sudo vim /etc/nginx/conf.d/vaultcabin.conf
```

```nginx
server {
    listen 80;
    server_name your-domain.com;

    client_max_body_size 20m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_request_buffering off;
        proxy_connect_timeout 600s;
        proxy_send_timeout 600s;
        proxy_read_timeout 600s;
    }
}
```

说明：

- `client_max_body_size` 不应小于前端分片大小（默认 5 MB）。
- `proxy_request_buffering off` 用于流式上传。
- 大文件下载和长连接需要较长的 `proxy_read_timeout`。

检查并重载：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

如需 HTTPS，可用 certbot 申请证书并配置 80 到 443 的跳转。

## 10. 防火墙与端口

如果启用了防火墙，放行 HTTP/HTTPS：

```bash
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
```

不建议直接暴露 3000 端口到公网，应用端口只监听本机或内网，由 Nginx 统一入口。

## 11. 首次登录后的检查

- 立即修改初始管理员密码。
- 确认 `AUTH_SECRET` 已设置且未出现在前端、日志或仓库中。
- 检查 `/data/vaultcabin/data/storage` 的权限和磁盘空间。
- 配置 PostgreSQL 与存储目录的备份。
- 如需 OnlyOffice，按第 15 节部署 Document Server 并补充 `ONLYOFFICE_URL`、`ONLYOFFICE_INTERNAL_URL`、`ONLYOFFICE_JWT_SECRET`。
- 按需在管理后台创建用户、配额和认证配置。

## 12. 备份

数据库与文件存储必须成对备份：

```bash
# PostgreSQL 逻辑备份
pg_dump -Fc -h 127.0.0.1 -U vaultcabin vaultcabin > /data/backup/vaultcabin-$(date +%F).dump

# 文件存储备份
tar -czf /data/backup/storage-$(date +%F).tar.gz -C /data/vaultcabin/data storage
```

建议将备份同步到另一台服务器或对象存储，并定期做恢复演练。

## 13. 升级

升级前先备份数据库与存储，并保留当前 `.env`。

`update-vaultcabin.sh` 通过安装目录下的 `VERSION` 文件（默认 `/data/vaultcabin/VERSION`）判断当前版本，不会执行应用二进制或查询数据库。v1.1.0 起发布包内置 `app/VERSION`，脚本会自动回退读取并同步到安装目录。

从 v1.0.0 手动解压部署且没有该文件时，先补写版本标记：

```bash
echo "v1.0.0" | sudo tee /data/vaultcabin/VERSION
cat /data/vaultcabin/VERSION
```

使用在线更新脚本：

```bash
sudo bash scripts/update-vaultcabin.sh --check
sudo INSTALL_DIR=/data/vaultcabin bash scripts/update-vaultcabin.sh
```

脚本不在当前目录时，使用实际路径；更新并通过健康检查后，再按 13.1 至 13.3 处理数据库变更。

也可以手动替换：

```bash
sudo systemctl stop vaultcabin

# 备份 .env
cp /data/vaultcabin/app/.env /data/vaultcabin/app.env.bak

# 下载并解压新版本到临时目录
mkdir -p /data/vaultcabin/app-new
tar -xzf vaultcabin-<新版本>.tar.gz -C /data/vaultcabin/app-new --strip-components=1

# 替换应用文件，恢复 .env
rsync -a --delete /data/vaultcabin/app-new/ /data/vaultcabin/app/
cp /data/vaultcabin/app.env.bak /data/vaultcabin/app/.env

sudo systemctl start vaultcabin
```

说明：

- `STORAGE_ROOT` 位于应用目录之外，升级不会影响文件数据。
- 新版 `db-init` 只负责首次初始化，已存在的数据库不会重复建表。
- Release 包不包含 pnpm、Prisma CLI 与 `prisma/schema.prisma`，不要直接执行 `pnpm db:push`。
- `scripts/update-vaultcabin.sh` 只负责下载、替换应用与 `db-init` 包并重启，不执行数据库变更；更新完成后按 13.1 至 13.3 处理数据库变更。
- v1.1.0 仅新增分享查询索引，不影响功能，不执行也可以正常启动；如需同步索引，按 13.1 使用 `psql` 操作。
- v1.1.1 为 `users` 表新增 `defaultSpaceId` 字段，已有数据库必须按 13.2 执行一次字段 SQL；不执行时设置默认空间会失败，其余功能不受影响。
- v1.1.2 将最近访问改为按用户记录，新增 `file_access` 表；已有数据库必须按 13.3.1 执行建表 SQL，否则预览、下载与最近访问页会因缺少表而报错。
- v1.1.2 为文件与文件夹新增 `lastModifierName` 字段，用于列表展示最后修改者；已有数据库必须按 13.3.2 执行字段 SQL，否则文件列表查询会失败。
- Docker 镜像与 Docker Compose 部署同样适用上述规则：镜像只运行应用本身，`db-init` 仅在 `users` 表不存在时建表，已有数据库升级必须按 13.1 至 13.3 手动执行 SQL。
- 如果新版本包含不兼容的表或字段变更，才需要清空目标数据库后重新执行 `db-init`；本项目不维护增量迁移脚本。

### 13.1 v1.1.0 分享索引同步（可选）

v1.1.0 为 `share` 表新增两个索引，用于优化团队空间分享查询。它们不改变表结构，也不影响已有数据。

> 使用 `scripts/update-vaultcabin.sh` 完成应用更新并通过健康检查后，再执行本节 SQL；该脚本不会自动创建索引。

**1. 连接数据库**

直接复用应用目录下的 `.env`，避免手动输入密码：

```bash
cd /data/vaultcabin/app
set -a
. ./.env
set +a

PGSSLMODE="${DB_SSLMODE:-prefer}" PGPASSWORD="$DB_PASSWORD" \
  psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME"
```

如果 `.env` 中使用了 `DATABASE_URL`，也可以直接执行 `psql "$DATABASE_URL"`。

**2. 执行索引 SQL**

```sql
CREATE INDEX IF NOT EXISTS "share_fileId_idx" ON "share" ("fileId");
CREATE INDEX IF NOT EXISTS "share_folderId_idx" ON "share" ("folderId");
```

**3. 验证索引**

```sql
SELECT indexname FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename = 'share'
  AND indexname IN ('share_fileId_idx', 'share_folderId_idx');
```

应返回 2 行。如果使用了自定义 schema，请把 `public` 替换为实际 schema。

**4. 退出**

```sql
\q
```

补充说明：

- 两条语句可重复执行，`IF NOT EXISTS` 已做保护。
- 如果 `share` 表数据量较大，可逐条改用 `CREATE INDEX CONCURRENTLY IF NOT EXISTS ...`，该形式不能在事务块中执行。
- 使用 Docker Compose 内置 PostgreSQL 时，可进入数据库容器执行相同 SQL：

```bash
docker compose -f deploy/docker-compose.yml exec postgres psql -U postgres -d vaultcabin
```

compose 服务名为 `postgres`（容器名 `vaultcabin-postgres`），不是 `db`；数据库用户名和库名按实际 `.env` 的 `DB_USER`、`DB_NAME` 调整。

### 13.2 v1.1.1 默认空间字段同步（必须）

v1.1.1 为 `users` 表新增 `defaultSpaceId` 字段和外键。`db-init` 只在首次建库时创建表结构，已有数据库需要手动执行一次本节 SQL；源码部署也可以直接执行 `pnpm db:push`。

**1. 连接数据库**

与 13.1 相同，复用 `/data/vaultcabin/app/.env`：

```bash
cd /data/vaultcabin/app
set -a
. ./.env
set +a

PGSSLMODE="${DB_SSLMODE:-prefer}" PGPASSWORD="$DB_PASSWORD" \
  psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME"
```

**2. 执行字段 SQL**

```sql
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "defaultSpaceId" TEXT;

CREATE INDEX IF NOT EXISTS "users_defaultSpaceId_idx" ON "users" ("defaultSpaceId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_defaultSpaceId_fkey'
  ) THEN
    ALTER TABLE "users"
      ADD CONSTRAINT "users_defaultSpaceId_fkey"
      FOREIGN KEY ("defaultSpaceId") REFERENCES "space"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
```

**3. 验证**

```sql
SELECT column_name FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'defaultSpaceId';

SELECT conname FROM pg_constraint WHERE conname = 'users_defaultSpaceId_fkey';
```

两条查询应各返回 1 行。如果使用了自定义 schema，请把 `public` 替换为实际 schema。

补充说明：

- 字段允许为空，不需要回填数据；`NULL` 表示个人空间。
- 外键使用 `ON DELETE SET NULL`，团队空间被删除后用户默认空间会自动回到个人空间。
- 语句可重复执行；已有字段、索引或约束时不会重复创建。
- 使用 Docker Compose 内置 PostgreSQL 时，进入数据库容器执行同一段 SQL：

```bash
docker compose -f deploy/docker-compose.yml exec postgres psql -U postgres -d vaultcabin
```

- 在应用容器内执行 `node /app/db-init.mjs` 无效：`db-init` 检测到 `users` 表已存在会直接跳过建表，不会补字段。

### 13.3 v1.1.2 最近访问与最后修改者同步（必须）

v1.1.2 将最近访问改为按用户记录，并新增文件/文件夹最后修改者字段。已有数据库需要依次执行 13.3.1 与 13.3.2 的 SQL；源码部署也可以直接执行 `pnpm db:push`。

#### 13.3.1 最近访问表同步

最近访问从文件级全局时间改为按用户记录，对应新增 `file_access` 表。

**1. 连接数据库**

与 13.1 相同，复用 `/data/vaultcabin/app/.env`：

```bash
cd /data/vaultcabin/app
set -a
. ./.env
set +a

PGSSLMODE="${DB_SSLMODE:-prefer}" PGPASSWORD="$DB_PASSWORD" \
  psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME"
```

**2. 执行建表 SQL**

```sql
CREATE TABLE IF NOT EXISTS "file_access" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "fileId" TEXT NOT NULL,
  "accessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "file_access_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "file_access_userId_fileId_key"
  ON "file_access" ("userId", "fileId");

CREATE INDEX IF NOT EXISTS "file_access_userId_accessedAt_idx"
  ON "file_access" ("userId", "accessedAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'file_access_userId_fkey'
  ) THEN
    ALTER TABLE "file_access"
      ADD CONSTRAINT "file_access_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "users"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'file_access_fileId_fkey'
  ) THEN
    ALTER TABLE "file_access"
      ADD CONSTRAINT "file_access_fileId_fkey"
      FOREIGN KEY ("fileId") REFERENCES "file"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
```

**3. 验证**

```sql
SELECT indexname FROM pg_indexes
WHERE schemaname = 'public' AND tablename = 'file_access';
```

应返回 3 行：主键索引 `file_access_pkey`、唯一索引 `file_access_userId_fileId_key` 与查询索引 `file_access_userId_accessedAt_idx`。也可以执行 `\d "file_access"` 检查字段与外键。

**4. 可选：回填旧访问记录**

```sql
INSERT INTO "file_access" ("id", "userId", "fileId", "accessedAt")
SELECT gen_random_uuid()::text, "ownerId", "id", "lastAccessedAt"
FROM "file"
WHERE "lastAccessedAt" IS NOT NULL
ON CONFLICT ("userId", "fileId") DO NOTHING;
```

回填只把旧的全局访问时间记给文件所有者；团队空间其他成员的记录从升级后重新累计。

补充说明：

- 访问记录按用户隔离，团队空间内他人创建的文件在预览或下载后也会进入该用户自己的最近访问。
- 用户或文件被彻底删除时，对应访问记录会级联清理；回收站中的文件不会出现在最近访问。
- 语句可重复执行；表、索引或约束已存在时不会重复创建。
- 使用 Docker Compose 内置 PostgreSQL 时，进入数据库容器执行同一段 SQL：

```bash
docker compose -f deploy/docker-compose.yml exec postgres psql -U postgres -d vaultcabin
```

#### 13.3.2 最后修改者字段同步

文件列表新增“最后修改者”列，`file` 与 `folder` 表需要增加 `lastModifierName` 字段。

**1. 连接数据库**

与 13.3.1 相同，复用 `/data/vaultcabin/app/.env`。

**2. 执行字段 SQL**

```sql
ALTER TABLE "file" ADD COLUMN IF NOT EXISTS "lastModifierName" TEXT;
ALTER TABLE "folder" ADD COLUMN IF NOT EXISTS "lastModifierName" TEXT;

UPDATE "file" SET "lastModifierName" = "creatorName"
WHERE "lastModifierName" IS NULL AND "creatorName" IS NOT NULL;

UPDATE "folder" SET "lastModifierName" = "creatorName"
WHERE "lastModifierName" IS NULL AND "creatorName" IS NOT NULL;
```

**3. 验证**

```sql
SELECT table_name, column_name FROM information_schema.columns
WHERE table_schema = 'public' AND column_name = 'lastModifierName'
ORDER BY table_name;
```

应返回 2 行（`file`、`folder`）。如果使用了自定义 schema，请把 `public` 替换为实际 schema。

补充说明：

- 字段按用户显示名称快照保存，与“创建者”一致；历史数据回填为创建者。
- 之后的重命名、移动、文本/Office 保存、上传新版本与版本回滚都会更新该字段。
- 语句可重复执行；字段已存在时不会重复创建或覆盖已有值。
- 使用 Docker Compose 内置 PostgreSQL 时，进入数据库容器执行同一段 SQL：

```bash
docker compose -f deploy/docker-compose.yml exec postgres psql -U postgres -d vaultcabin
```

## 14. Docker 部署（可选）

如果服务器没有 Node.js，可使用 Docker 镜像配合外部 PostgreSQL：

```bash
docker run -d \
  --name vaultcabin \
  --restart unless-stopped \
  --add-host host.docker.internal:host-gateway \
  -p 3000:3000 \
  -e DB_HOST=host.docker.internal \
  -e DB_PORT=5432 \
  -e DB_NAME=vaultcabin \
  -e DB_USER=vaultcabin \
  -e DB_PASSWORD=你的数据库密码 \
  -e AUTH_SECRET=你的随机密钥 \
  -e RUN_DB_INIT=true \
  -v /data/vaultcabin/data/storage:/app/storage \
  registry.cn-shenzhen.aliyuncs.com/zyx3721/vaultcabin:1.1.2
```

首次启动可使用 `RUN_DB_INIT=true` 自动初始化，完成后删除该环境变量并重建容器。

使用宿主机 PostgreSQL 时，需要：

- PostgreSQL 监听 Docker 网桥可访问的地址；
- `pg_hba.conf` 允许 Docker 网段连接；
- 防火墙放行容器到数据库端口的访问。

## 15. OnlyOffice 部署（可选）

仓库根目录的 `docker-compose.onlyoffice.yml` 用于单独启动 OnlyOffice Document Server（下称 Document Server），为 DOC/DOCX/XLS/XLSX/PPT/PPTX 提供高保真预览和在线编辑。未部署时应用会自动回退到浏览器端基础预览，不影响文件管理、上传和分享。

> Release 压缩包只包含应用与 `db-init`，不包含该 Compose 文件，请按 15.4 从对应版本的仓库获取。

### 15.1 三个地址与调用方向

OnlyOffice 需要三组配置配合工作，缺任意一个都会视为未启用：

| 变量 | 示例 | 由谁访问 | 作用 |
| --- | --- | --- | --- |
| `ONLYOFFICE_URL` | `https://office.example.com` | 浏览器、VaultCabin 应用 | 浏览器加载编辑器脚本与 iframe；保存时应用从该地址下载编辑结果 |
| `ONLYOFFICE_INTERNAL_URL` | `http://host.docker.internal:3000` | Document Server 容器 | 拉取待编辑的原文件、提交保存回调，地址指向 VaultCabin 应用 |
| `ONLYOFFICE_JWT_SECRET` | 随机十六进制字符串 | 双方 | 应用签发配置，Document Server 校验；编辑结果下载与保存回调也使用同一密钥 |

```text
浏览器 ──加载 api.js 与编辑器──▶ ONLYOFFICE_URL（Document Server）

Document Server ──拉取原文件 / 提交保存回调──▶ ONLYOFFICE_INTERNAL_URL（VaultCabin）
VaultCabin ──保存时下载编辑结果──▶ ONLYOFFICE_URL（Document Server）
```

注意 `ONLYOFFICE_INTERNAL_URL` 指向的是 VaultCabin 应用，而不是 Document Server；它只需要 Document Server 容器能访问，不需要对公网开放。

### 15.2 前置条件

- 已安装 Docker Engine 20.10+ 与 Docker Compose v2 插件
- 建议 2 核 4 GB 内存以上（Document Server 自身通常占用 2 GB 左右）
- 至少 5 GB 可用磁盘（镜像与字体缓存较大）
- 一个未被占用的端口，Compose 默认使用 `8080`
- 生产环境建议准备 `office.example.com` 域名与 HTTPS 证书

检查 Docker：

```bash
docker --version
docker compose version
```

### 15.3 配置应用环境变量

先生成 JWT 密钥，使用十六进制可以避免 `$` 等字符被 Compose 当作变量插值：

```bash
openssl rand -hex 32
```

编辑 `/data/vaultcabin/app/.env`，在文件末尾追加（把示例值替换为实际值）：

```ini
ONLYOFFICE_URL=http://<服务器IP>:8080
ONLYOFFICE_INTERNAL_URL=http://host.docker.internal:3000
ONLYOFFICE_JWT_SECRET=替换为刚才生成的十六进制字符串
```

- 暂时没有域名时，`ONLYOFFICE_URL` 可以先用 `http://<服务器IP>:8080` 验证；该地址必须能被浏览器访问。
- 应用通过 systemd 运行时默认监听 `0.0.0.0:3000`（见第 8 节），Document Server 容器可以经 `host.docker.internal:3000` 访问；如果改成只监听 `127.0.0.1`，容器将无法回源。
- 三行变量只保留一份；修改后限制文件权限：

```bash
chmod 600 /data/vaultcabin/app/.env
```

确认 `.env` 的属主仍是运行应用的用户（本文为 `vaultcabin`），否则应用会因读取不到配置而启动失败。

### 15.4 获取并启动 Document Server

从当前版本对应的仓库标签下载 Compose 文件：

```bash
cd /data/vaultcabin
VERSION=$(tr -d '[:space:]' < VERSION)
VERSION="${VERSION#v}"
curl -fL -o docker-compose.onlyoffice.yml \
  "https://raw.githubusercontent.com/zyx3721/VaultCabin/v${VERSION}/docker-compose.onlyoffice.yml"
```

如果服务器无法访问 GitHub，也可以直接在仓库根目录复制 `docker-compose.onlyoffice.yml` 到 `/data/vaultcabin/`。该文件的关键配置：

| 配置 | 说明 |
| --- | --- |
| `ports: "8080:80"` | 把容器 80 端口映射到宿主机 8080；端口冲突时同时修改左侧端口和 `ONLYOFFICE_URL` |
| `JWT_ENABLED` / `JWT_SECRET` | 开启 JWT 校验，密钥由 `--env-file` 从应用 `.env` 注入；不要关闭 JWT |
| `ALLOW_PRIVATE_IP: "true"` | 允许 Document Server 从内网/私有地址拉取文档，VaultCabin 通常部署在内网，不要删除 |
| `extra_hosts: host.docker.internal` | 让容器可以访问宿主机，Linux 下由 `host-gateway` 提供 |
| `volumes` | 持久化缓存、字体、日志与许可证；业务文件仍保存在 VaultCabin 的 `STORAGE_ROOT` |

启动时通过 `--env-file` 复用应用配置里的 `ONLYOFFICE_JWT_SECRET`：

```bash
cd /data/vaultcabin
docker compose --env-file /data/vaultcabin/app/.env \
  -f docker-compose.onlyoffice.yml up -d
```

`--env-file` 只用于 Compose 变量替换，不会把 VaultCabin 的数据库等变量注入 Document Server。

首次启动需要初始化字体缓存等服务，通常需要 1～5 分钟。查看状态与日志：

```bash
docker compose --env-file /data/vaultcabin/app/.env \
  -f docker-compose.onlyoffice.yml ps
docker compose --env-file /data/vaultcabin/app/.env \
  -f docker-compose.onlyoffice.yml logs -f onlyoffice
```

健康检查返回 `true` 表示服务就绪：

```bash
curl -fsS http://127.0.0.1:8080/healthcheck && echo
```

如果暂时使用 `http://<服务器IP>:8080` 直连验证，还需要在系统防火墙和云服务器安全组放行 8080；配置 Nginx 后应改为只监听 `127.0.0.1` 并关闭该端口的外网访问。

然后重启应用，使新的环境变量生效：

```bash
sudo systemctl restart vaultcabin
```

### 15.5 配置 HTTPS 反向代理（生产推荐）

如果 VaultCabin 使用 HTTPS，而 `ONLYOFFICE_URL` 仍是 `http://`，浏览器会按混合内容拦截编辑器。生产环境建议给 Document Server 单独配置域名和证书。

**1. 调整端口绑定**

使用 Nginx 代理后，不应把 8080 暴露到公网。编辑 `/data/vaultcabin/docker-compose.onlyoffice.yml`：

```yaml
ports:
  - "127.0.0.1:8080:80"
```

重新创建容器使端口变更生效：

```bash
docker compose --env-file /data/vaultcabin/app/.env \
  -f docker-compose.onlyoffice.yml up -d
```

**2. 配置 Nginx**

先为 `office.example.com` 添加 DNS 解析，指向服务器 IP，然后创建 `/etc/nginx/conf.d/onlyoffice.conf`：

```nginx
map $http_upgrade $onlyoffice_connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 80;
    server_name office.example.com;

    client_max_body_size 100m;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $onlyoffice_connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }
}
```

检查并重载：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

确认 `http://office.example.com/healthcheck` 返回 `true` 后，用 certbot 申请证书并自动补充 443 配置：

```bash
sudo certbot --nginx -d office.example.com
```

如果使用已有的通配符证书，则手动在 server 块中加入 `listen 443 ssl`、证书路径和 80 到 443 的跳转，并确保保留上面的 WebSocket 相关请求头。

**3. 更新应用配置**

```ini
ONLYOFFICE_URL=https://office.example.com
```

```bash
sudo systemctl restart vaultcabin
```

说明：

- WebSocket 请求头不能省略，否则编辑器可能一直加载或无法协同保存。
- 证书必须是应用信任的证书；自签证书会导致保存时应用下载编辑结果失败，推荐使用 Let's Encrypt 等受信任证书。
- 防火墙只需放行 80/443，使用 Nginx 时不要放行 8080：`sudo ufw allow 80/tcp`、`sudo ufw allow 443/tcp`。

### 15.6 使用 Docker Compose 部署 VaultCabin 时

VaultCabin 本身通过 `deploy/docker-compose.yml` 部署时，配置方式略有差异。以下命令在仓库根目录（即 `deploy/` 的上一级）执行，并假定 `docker-compose.onlyoffice.yml` 已放在该目录：

**1. 修改 `deploy/.env`**

```ini
ONLYOFFICE_URL=https://office.example.com
ONLYOFFICE_INTERNAL_URL=http://host.docker.internal:3000
ONLYOFFICE_JWT_SECRET=替换为随机十六进制字符串
```

**2. 重建应用容器并启动 Document Server**

```bash
docker compose -f deploy/docker-compose.yml up -d --force-recreate vaultcabin
docker compose --env-file deploy/.env -f docker-compose.onlyoffice.yml up -d
```

说明：

- `vaultcabin` 容器通过 `ONLYOFFICE_URL` 访问 Document Server，该地址必须从容器内可达。使用 HTTPS 域名时要保证容器能解析并访问该域名；如内网 DNS 受限，可在应用容器中增加 `extra_hosts`，把 `office.example.com` 指向宿主机内网 IP，而不是把 `ONLYOFFICE_URL` 改成 HTTP（HTTPS 页面会拦截混合内容）。
- Document Server 通过 `host.docker.internal:3000` 访问已发布到宿主机的应用端口；`deploy/docker-compose.yml` 默认发布 `3000:3000`，保持不变即可。
- 如果把应用端口改成只绑定 `127.0.0.1`，`host.docker.internal:3000` 将无法访问，需要改用同一 Docker 网络中的服务名。
- 修改 `deploy/.env` 后必须重建应用容器，仅重启不会加载新的环境变量。

### 15.7 验证

1. Document Server 健康检查返回 `true`。
2. 在 VaultCabin 中打开一个 DOCX 或 XLSX，Office 预览应使用 OnlyOffice 而不是浏览器端基础预览。
3. 点击编辑并保存，文件版本历史中应新增一个版本。
4. 检查日志：

```bash
docker logs --tail 100 vaultcabin-onlyoffice
sudo journalctl -u vaultcabin -n 100
```

### 15.8 日常运维

```bash
cd /data/vaultcabin

# 查看状态与日志
docker compose --env-file /data/vaultcabin/app/.env \
  -f docker-compose.onlyoffice.yml ps
docker logs -f vaultcabin-onlyoffice

# 重启或停止
docker compose --env-file /data/vaultcabin/app/.env \
  -f docker-compose.onlyoffice.yml restart onlyoffice
docker compose --env-file /data/vaultcabin/app/.env \
  -f docker-compose.onlyoffice.yml down
```

- `down` 会保留数据卷，`down -v` 会删除卷（缓存、字体与许可证），不要随意执行。
- 业务文件保存在 VaultCabin 的 `STORAGE_ROOT`，Document Server 的卷只保存缓存、字体、日志和许可证；如使用商业许可证，建议备份 `onlyoffice_data` 卷。
- 升级镜像：

```bash
docker compose --env-file /data/vaultcabin/app/.env \
  -f docker-compose.onlyoffice.yml pull onlyoffice
docker compose --env-file /data/vaultcabin/app/.env \
  -f docker-compose.onlyoffice.yml up -d onlyoffice
```

生产环境建议把 Compose 中的 `latest` 固定为具体版本，避免自动升级引入不兼容变更。

- 更换 JWT 密钥时，应用与 Document Server 必须同时更新：

```bash
# 1. 修改 /data/vaultcabin/app/.env 中的 ONLYOFFICE_JWT_SECRET
# 2. 重建 Document Server
docker compose --env-file /data/vaultcabin/app/.env \
  -f docker-compose.onlyoffice.yml up -d --force-recreate onlyoffice
# 3. 重启应用
sudo systemctl restart vaultcabin
```

### 15.9 常见问题

#### 编辑器一直加载，日志提示无法下载文档

说明 Document Server 访问不到 `ONLYOFFICE_INTERNAL_URL`。在容器内测试：

```bash
docker exec vaultcabin-onlyoffice curl -I http://host.docker.internal:3000/api/health
```

如果失败，依次检查：

- 应用是否监听 `0.0.0.0`，而不是仅 `127.0.0.1`；
- 宿主机防火墙是否放行 Docker 网桥到 3000 端口的访问；
- Docker 版本是否支持 `host-gateway`，较旧环境可把 `ONLYOFFICE_INTERNAL_URL` 改为 Docker 网桥网关地址或宿主机内网 IP。

#### 提示 The document security token is not correctly formed

应用与 Document Server 的 JWT 密钥不一致。确认 `docker-compose.onlyoffice.yml` 启动时使用了同一个 `--env-file`，修改密钥后重建 Document Server 并重启应用。

如果 Compose 启动时直接报 `请先在 .env 中设置 ONLYOFFICE_JWT_SECRET`，说明 `--env-file` 路径不正确，或应用 `.env` 中的变量仍处于注释状态。

#### 编辑器空白或控制台提示混合内容

VaultCabin 是 HTTPS，但 `ONLYOFFICE_URL` 是 HTTP。按 15.5 为 Document Server 配置 HTTPS，并把 `ONLYOFFICE_URL` 改为 `https://` 地址后重启应用。

#### 保存后没有生成新版本

通常是保存回调不可达。检查 Document Server 日志是否有回调失败，以及应用日志中是否出现 `[onlyoffice] 回写文件失败`。同时确认 `ONLYOFFICE_INTERNAL_URL` 从容器内可访问。

#### 保存时提示证书错误

应用无法信任 Document Server 的 HTTPS 证书，常见于自签证书。改用受信任证书，或在应用运行环境中显式信任该证书。

#### 8080 端口被占用

同时修改 Compose 的端口映射和 `ONLYOFFICE_URL`，然后重新创建容器：

```bash
docker compose --env-file /data/vaultcabin/app/.env \
  -f docker-compose.onlyoffice.yml up -d
sudo systemctl restart vaultcabin
```

#### 容器反复重启或内存不足

Document Server 对内存较敏感，用 `docker stats` 观察占用，必要时增加内存或交换分区。官方社区版对并发连接数也有限制，商业使用前请确认许可范围。

#### 打开文档提示无法访问私有地址

确认 Compose 中的 `ALLOW_PRIVATE_IP: "true"` 没有被删除。VaultCabin 常部署在内网，该配置允许 Document Server 从私有地址拉取文档。

## 16. 常见问题

### 启动时报数据库连接失败

检查：

- PostgreSQL 是否运行；
- `DB_HOST`、`DB_PORT`、`DB_NAME`、`DB_USER`、`DB_PASSWORD` 是否正确；
- PostgreSQL 是否允许来自应用所在地址的连接；
- 防火墙是否放行数据库端口。

### db-init 提示缺少数据库配置

确认 `.env` 位于 `/data/vaultcabin/app/.env`，或通过 `DB_INIT_ENV` 指定正确路径。

### 上传大文件返回 413

调大 Nginx 的 `client_max_body_size`，并确认其不小于前端分片大小。

### Nginx 返回 502

检查：

```bash
sudo systemctl status vaultcabin
sudo journalctl -u vaultcabin -n 100
curl http://127.0.0.1:3000/api/health
```

### 存储目录权限错误

```bash
sudo chown -R vaultcabin:vaultcabin /data/vaultcabin/data/storage
```

### Node.js 版本不满足

```bash
node -v
```

需要 20.9 及以上；低于该版本请升级，或改用 Docker 镜像。

### RHEL/CentOS 7 报 Prisma Query Engine 缺失

如果启动时报：

```text
Prisma Client could not locate the Query Engine for runtime "rhel-openssl-1.0.x"
```

说明发布包只包含 Debian 的 Prisma 引擎。当前项目已在 `prisma/schema.prisma` 中声明：

```prisma
binaryTargets = ["native", "rhel-openssl-1.0.x"]
```

请使用包含该引擎的新版发布包重新部署。若自行构建，确认 `src/generated/prisma` 下存在：

```text
libquery_engine-rhel-openssl-1.0.x.so.node
```

Docker 镜像内部使用 Debian 运行时，不受宿主机 RHEL/CentOS 的 OpenSSL 版本影响。