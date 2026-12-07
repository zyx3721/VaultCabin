#!/bin/sh
set -e

# 首次部署可设置 RUN_DB_INIT=true，初始化完成后自动继续启动应用。
if [ "${RUN_DB_INIT:-false}" = "true" ]; then
  node /app/db-init.mjs
fi

exec node /app/server.js
