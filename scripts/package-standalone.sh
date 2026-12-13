#!/usr/bin/env bash
# 打包当前 .next/standalone 为可迁移的 Linux 发布包。
# 用法：bash scripts/package-standalone.sh <版本> [产物后缀]
set -euo pipefail

VERSION="${1:?用法: bash scripts/package-standalone.sh <版本> [产物后缀]}"
ASSET_SUFFIX="${2:-}"

SERVER_JS="$(find .next/standalone -maxdepth 4 -name server.js -type f | head -1)"
if [[ -z "${SERVER_JS}" ]]; then
  echo "未找到 .next/standalone/server.js" >&2
  exit 1
fi

APP_ROOT="$(dirname "${SERVER_JS}")"
node scripts/prepare-standalone.mjs "${APP_ROOT}"

rm -rf release/vaultcabin
mkdir -p release/vaultcabin
cp "${APP_ROOT}/server.js" release/vaultcabin/server.js
cp "${APP_ROOT}/package.json" release/vaultcabin/package.json
cp -r "${APP_ROOT}/node_modules" release/vaultcabin/node_modules
cp -r "${APP_ROOT}/.next" release/vaultcabin/.next
rm -rf release/vaultcabin/.next/static
cp -r .next/static release/vaultcabin/.next/static
cp -r public release/vaultcabin/public
mkdir -p release/vaultcabin/src
rm -rf release/vaultcabin/src/generated
cp -r src/generated release/vaultcabin/src/generated

ENGINES="$(find release/vaultcabin/src/generated/prisma -name 'libquery_engine-*.so.node' -print)"
if [[ -z "${ENGINES}" ]]; then
  echo "发布包缺少 Prisma 查询引擎" >&2
  exit 1
fi
echo "已包含 Prisma 查询引擎："
echo "${ENGINES}"

cp deploy/.env.example release/vaultcabin/.env.example
printf '%s\n' "${VERSION}" > release/vaultcabin/VERSION
cat > release/vaultcabin/START.txt <<'EOF'
VaultCabin standalone 发布包

1. 解压本压缩包。
2. 复制 .env.example 为 .env，配置 DB_* 与 AUTH_SECRET。
3. 首次部署：解压 vaultcabin-db-init-<版本>.tar.gz，执行
   DB_INIT_ENV=$PWD/.env node ../db-init/db-init.mjs
4. 启动：node server.js
5. 访问 http://localhost:3000
6. VERSION 文件记录发布版本，请保留；在线更新脚本依赖它识别当前版本。

运行环境：Node.js 20.9+（推荐 22 LTS）与 PostgreSQL。
请使用与服务器 CPU 架构对应的发布包（x86_64 或 arm64）。
升级时替换应用包；数据库结构变更请清空数据库后使用新版 db-init 重新初始化。
EOF

ASSET="vaultcabin-${VERSION}${ASSET_SUFFIX}.tar.gz"
tar -czf "${ASSET}" -C release vaultcabin
echo "已生成 ${ASSET}"
