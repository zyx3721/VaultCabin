# scripts 目录说明

本目录存放两类脚本：

1. **运行时脚本**：被 `package.json` 直接调用，参与开发、构建、数据库初始化。
2. **手动验证脚本**：需要本地服务或数据库，按需执行，不参与生产运行。

## 运行时脚本

| 文件                | 作用                                      | 调用方                                                                          |
| ------------------- | ----------------------------------------- | ------------------------------------------------------------------------------- |
| `with-db.mjs`       | 加载 `.env`、拼装数据库连接串后启动子命令 | `dev` / `build` / `start` / `db:generate` / `db:push` / `db:seed` / `db:studio` |
| `ensure-prisma.mjs` | 缺失或过期时自动生成 Prisma Client        | `dev` / `build`                                                                 |
| `init-postgres.mjs` | 初始化 PostgreSQL 数据库与角色            | `pnpm db:init`                                                                  |
| `reset-db.mjs`      | 重建数据库并重新执行初始化数据            | `pnpm db:reset --yes`                                                           |
| `db-init.mjs`       | standalone 发布包专用：建库、建表、写管理员 | 构建时打包为 `db-init.mjs`，部署时 `node db-init.mjs`                         |
| `prepare-standalone.mjs` | 补全 standalone 被裁剪的依赖并改写绝对符号链接 | CI 打包与 Docker 构建                                                       |
| `package-standalone.sh` | 打包 standalone 应用，支持传入 arm64 等产物后缀 | CI x86_64 / arm64 打包                                                      |
| `recalculate-space-quota.mjs` | 重算个人用量与团队空间用量，支持只读演练和 `--apply` | `pnpm space:quota:recalc`（升级团队空间独立配额时执行） |
| `lib/env.mjs`       | 读取 `.env`、构造数据库 URL 的共享工具    | 被上述脚本及部分冒烟脚本引用                                                    |

`pnpm dev` 与 `pnpm build` 会先执行 `ensure-prisma.mjs`：如果 `src/generated/prisma` 缺失，或 `prisma/schema.prisma` 比生成结果新，就自动执行 `prisma generate`。它只生成代码，不会创建数据库、同步表结构或写入管理员。

## 手动验证脚本

这些脚本默认连接 `http://127.0.0.1:3000`，可通过 `BASE_URL` 覆盖；账号可用 `SMOKE_EMAIL` / `SMOKE_PASSWORD` 覆盖。

| 文件                           | 覆盖范围                                                            |
| ------------------------------ | ------------------------------------------------------------------- |
| `smoke-test.mjs`               | 登录、上传、文件夹、分享、回收站等基础链路                          |
| `smoke-test-p0p2.mjs`          | 收藏、排序筛选分页、文件夹树、缩略图、最近访问、ZIP 下载、批量删除  |
| `smoke-test-spaces.mjs`        | 团队空间创建、邀请、角色权限、空间隔离、回收站                      |
| `smoke-test-audit.mjs`         | 审计日志筛选、时间范围、分页                                        |
| `smoke-test-notifications.mjs` | 分享下载通知、未读数、全部已读                                      |
| `smoke-test-versions.mjs`      | 文件版本上传、回滚、永久删除                                        |
| `smoke-test-auth-v2.mjs`       | 用户名/邮箱登录、认证配置、企业微信跳转、SMTP 找回密码              |
| `cleanup-space-smoke.mjs`      | 清理 `smoke-test-spaces.mjs` 产生的空间与测试用户，需要传入 `TRACE` |
| `seed-demo.mjs`                | 生成演示账号、文件、版本、团队空间、分享、通知与审计数据；`--force` 重建 |

冒烟脚本会写入测试数据，建议在开发库执行，不要对生产库运行。

## 清理脚本

| 文件                   | 作用                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------- |
| `cleanup-upload-tmp.mjs` | 清理 `storage/tmp` 中无数据库会话或超过 24 小时的孤儿分片，供 `pnpm storage:cleanup` 与 cron 使用 |
| `clean-vaultcabin.ps1` | 列出并清理 `.next`、`tsconfig.tsbuildinfo`、`storage/tmp` 内容、Prisma Client 和 `node_modules` |
| `clean-vaultcabin.bat` | 双击启动 PowerShell 清理脚本的入口                                                              |

默认会清理：

- `.next`、`tsconfig.tsbuildinfo`、`storage/tmp` 内容
- `src/generated/prisma`（Prisma 生成客户端）
- `node_modules`（项目依赖）

PowerShell 脚本支持：

```powershell
# 只预览，不删除
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/clean-vaultcabin.ps1 -DryRun

# 交互确认后清理全部内容
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/clean-vaultcabin.ps1

# 跳过确认
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/clean-vaultcabin.ps1 -Yes

# 保留依赖，只清理缓存和 Prisma Client
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/clean-vaultcabin.ps1 -SkipNodeModules

# 保留 Prisma Client
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/clean-vaultcabin.ps1 -SkipGenerated

# 只清理缓存，保留依赖和 Prisma Client
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/clean-vaultcabin.ps1 -SkipNodeModules -SkipGenerated
```

清理 `node_modules` 或 `src/generated/prisma` 后，启动前需要：

```bash
pnpm install   # 仅 node_modules 被删除时需要
pnpm dev       # Prisma Client 缺失或 schema 更新时会自动生成
```

如果只清理了 `.next` 等缓存，直接执行 `pnpm dev` 即可。需要立即重新生成 Prisma Client 时，仍可手动执行 `pnpm db:generate`。

删除采用不跟随符号链接/目录联接的递归方式，不会误删 pnpm 链接目标。不会删除 `storage/blobs`、`storage/thumbnails`、`.env`、数据库和业务源码。清理前建议停止 `pnpm dev` / `pnpm start`。
