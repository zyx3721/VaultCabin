# VaultCabin Linux 部署指南

本文档介绍在已安装 PostgreSQL 的 Linux 服务器上，使用 GitHub Release 提供的 standalone 应用包部署 VaultCabin 的完整流程。

适用版本：v1.2.2 及后续采用相同打包结构的版本。

## 1. 部署方式说明

VaultCabin 提供两种发布形态：

| 产物 | 用途 |
| --- | --- |
| `vaultcabin-<版本>.tar.gz` | x86_64 standalone 应用包，解压后直接运行 |
| `vaultcabin-<版本>-arm64.tar.gz` | arm64 standalone 应用包，解压后直接运行 |
| `vaultcabin-db-init-<版本>.tar.gz` | 数据库初始化包，首次部署执行一次 |
| Docker 镜像 | 适合不方便安装 Node.js 的环境 |

本文使用 Release 应用包配合本机 PostgreSQL 部署，不额外启动数据库容器。

如需要 DOC/DOCX/XLS/XLSX/PPT/PPTX 的高保真预览与在线编辑，另见 [OnlyOffice 部署配置指南](OnlyOffice部署配置指南.md)；本文档不展开 OnlyOffice 内容。

## 2. 前置条件

- Linux 服务器，x86_64 或 arm64 架构，建议 2 核 CPU、4 GB 内存以上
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

VERSION=1.2.2
BASE=https://github.com/zyx3721/VaultCabin/releases/download/v${VERSION}

case "$(uname -m)" in
  aarch64|arm64) APP_PKG="vaultcabin-${VERSION}-arm64.tar.gz" ;;
  *) APP_PKG="vaultcabin-${VERSION}.tar.gz" ;;
esac

curl -LO "${BASE}/${APP_PKG}"
curl -LO ${BASE}/vaultcabin-db-init-${VERSION}.tar.gz
curl -LO ${BASE}/SHA256SUMS

grep -E " (${APP_PKG}|vaultcabin-db-init-${VERSION}\.tar\.gz)$" SHA256SUMS | sha256sum -c -
```

确认压缩包与校验和文件位于同一目录，且校验结果为 `OK`。

## 4. 解压发布包

```bash
cd /data/vaultcabin
mkdir -p app db-init data/storage

case "$(uname -m)" in
  aarch64|arm64) APP_PKG="vaultcabin-${VERSION}-arm64.tar.gz" ;;
  *) APP_PKG="vaultcabin-${VERSION}.tar.gz" ;;
esac
tar -xzf "$APP_PKG" -C app --strip-components=1
tar -xzf vaultcabin-db-init-${VERSION}.tar.gz -C db-init --strip-components=1

# 记录当前版本，供在线更新脚本识别
if [ -f app/VERSION ]; then
  cp app/VERSION VERSION
else
  echo "v1.2.2" > VERSION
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
# 可选：登录会话空闲超时（小时，默认 12；支持小数）
# SESSION_TTL_HOURS=12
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
- `SESSION_TTL_HOURS` 控制登录会话空闲超时，默认 12 小时；支持小数，修改后需重启应用生效。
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
- 如需 OnlyOffice，按 [OnlyOffice 部署配置指南](OnlyOffice部署配置指南.md) 部署 Document Server，并补充 `ONLYOFFICE_URL`、`ONLYOFFICE_INTERNAL_URL`、`ONLYOFFICE_JWT_SECRET`。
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

脚本不在当前目录时，使用实际路径；更新并通过健康检查后，再按 13.1 至 13.3 处理数据库变更。脚本会按 `uname -m` 自动选择 x86_64 或 arm64 应用包。

也可以手动替换：

```bash
sudo systemctl stop vaultcabin

# 备份 .env
cp /data/vaultcabin/app/.env /data/vaultcabin/app.env.bak

# 下载并解压新版本到临时目录（arm64 使用 vaultcabin-<新版本>-arm64.tar.gz）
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

### 13.4 v1.2.0 团队空间独立配额同步（必须）

本次为 `space` 表新增 `quotaBytes`、`usedBytes`，并把团队空间文件及其历史版本从成员个人 `users.usedBytes` 迁移到空间用量。升级前请备份数据库与 `storage/`。

源码部署可直接执行：

```bash
pnpm db:push
pnpm space:quota:recalc --apply
```

`space:quota:recalc` 默认只打印差异；加上 `--apply` 才会写库。脚本可重复执行，第二次应显示 0 个调整。

Release 包或不方便使用源码脚本时，按以下 SQL 执行。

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

**2. 新增空间配额字段**

```sql
ALTER TABLE "space"
  ADD COLUMN IF NOT EXISTS "quotaBytes" DOUBLE PRECISION NOT NULL DEFAULT 107374182400;
ALTER TABLE "space"
  ADD COLUMN IF NOT EXISTS "usedBytes" DOUBLE PRECISION NOT NULL DEFAULT 0;
```

**3. 回填空间用量**

```sql
WITH version_totals AS (
  SELECT "fileId", SUM("size") AS version_bytes
  FROM "file_version"
  GROUP BY "fileId"
),
file_totals AS (
  SELECT f."spaceId" AS space_id,
         SUM(f."size" + COALESCE(v.version_bytes, 0)) AS used
  FROM "file" f
  LEFT JOIN version_totals v ON v."fileId" = f."id"
  WHERE f."spaceId" IS NOT NULL
  GROUP BY f."spaceId"
)
UPDATE "space" s
SET "usedBytes" = COALESCE(
  (SELECT ft.used FROM file_totals ft WHERE ft.space_id = s."id"),
  0
);
```

**4. 保证空间配额不低于已用量**

```sql
UPDATE "space"
SET "quotaBytes" = CEIL("usedBytes" / 1073741824.0) * 1073741824
WHERE "usedBytes" > "quotaBytes";
```

**5. 重算个人用量**

```sql
WITH version_totals AS (
  SELECT "fileId", SUM("size") AS version_bytes
  FROM "file_version"
  GROUP BY "fileId"
),
personal_totals AS (
  SELECT f."ownerId" AS owner_id,
         SUM(f."size" + COALESCE(v.version_bytes, 0)) AS used
  FROM "file" f
  LEFT JOIN version_totals v ON v."fileId" = f."id"
  WHERE f."spaceId" IS NULL
  GROUP BY f."ownerId"
)
UPDATE "users" u
SET "usedBytes" = COALESCE(
  (SELECT pt.used FROM personal_totals pt WHERE pt.owner_id = u."id"),
  0
);
```

**6. 验证**

```sql
SELECT "name", "usedBytes", "quotaBytes"
FROM "space"
ORDER BY "usedBytes" DESC
LIMIT 10;

SELECT "email", "usedBytes", "quotaBytes"
FROM "users"
ORDER BY "usedBytes" DESC
LIMIT 10;
```

补充说明：

- 新字段有默认值，已有空间会先得到 `quotaBytes = 100 GB`；第 4 步会把低于实际用量的空间抬升到足够容量，之后管理员可在「空间管理」中调整。
- 第 5 步会把个人用量重算为“个人空间文件 + 历史版本”，团队空间文件不再计入个人用量。
- 迁移后只有管理员可以创建团队空间；已存在的空间不受影响。
- 如果使用 Docker Compose 内置 PostgreSQL，可进入 `postgres` 服务执行同一段 SQL：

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
  registry.cn-shenzhen.aliyuncs.com/zyx3721/vaultcabin:1.2.2
```

首次启动可使用 `RUN_DB_INIT=true` 自动初始化，完成后删除该环境变量并重建容器。

使用宿主机 PostgreSQL 时，需要：

- PostgreSQL 监听 Docker 网桥可访问的地址；
- `pg_hba.conf` 允许 Docker 网段连接；
- 防火墙放行容器到数据库端口的访问。

## 15. 常见问题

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

### RHEL/CentOS 7 图片缩略图报 sharp 加载失败

如果日志出现：

```text
Could not load the "sharp" module using the linux-x64 runtime
ERR_DLOPEN_FAILED: /lib64/libstdc++.so.6: version `GLIBCXX_3.4.20' not found
```

说明系统的 glibc/libstdc++ 版本低于 sharp 0.35.x 预编译二进制的运行要求；其捆绑的 libvips 还需要 glibc 2.28。

当前项目已将 sharp 固定为 0.32.6，以兼容 CentOS/RHEL 7 的 glibc 2.17 与 libstdc++ 4.8。请使用包含该版本的新版发布包；若自行构建，确认：

```bash
node -e "console.log(require('sharp').versions.vips)"
# 应输出 8.14.5
find .next/standalone/node_modules -path '*sharp*' -name '*.node'
```

发布包内应存在 `sharp/build/Release/sharp-linux-x64.node`。

sharp 0.32.6 是兼容旧系统的版本，旧版 libvips 处理不受信任图片时存在安全风险；建议后续升级系统，或改用基于 Debian 的 Docker 镜像部署。

Docker 镜像内部使用 Debian 运行时，不受宿主机 RHEL/CentOS 的 OpenSSL 版本影响。