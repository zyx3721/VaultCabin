#!/bin/bash

BASE_DIR="${INSTALL_DIR:-/data/vaultcabin}"
APP_DIR="$BASE_DIR/app"
SERVER_NAME="vaultcabin"
PID_FILE="$BASE_DIR/vaultcabin.pid"
LOG_FILE="$BASE_DIR/vaultcabin.log"
NODE_BIN="${NODE_BIN:-node}"
APP_HOST="${APP_HOST:-0.0.0.0}"
PORT="${PORT:-3000}"

PID=$(cat "$PID_FILE" 2>/dev/null)

log_message() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" >> "$LOG_FILE"
}

is_running() {
    [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null
}

start_service() {
    if is_running; then
        echo -e "\033[33m$SERVER_NAME 服务已运行 (PID: $PID)！\033[0m"
        exit 0
    fi

    echo -n > "$PID_FILE"

    if [ ! -f "$APP_DIR/server.js" ]; then
        echo -e "\033[31m未找到 $APP_DIR/server.js，请先解压 standalone 发布包\033[0m"
        exit 1
    fi

    if ! command -v "$NODE_BIN" >/dev/null 2>&1; then
        echo -e "\033[31m未找到 Node.js：$NODE_BIN\033[0m"
        exit 1
    fi

    echo "正在启动 $SERVER_NAME..."
    cd "$APP_DIR" || exit 1

    log_message "========== 启动 $SERVER_NAME =========="
    HOSTNAME="$APP_HOST" PORT="$PORT" nohup "$NODE_BIN" server.js >> "$LOG_FILE" 2>&1 &

    NEW_PID=$!
    echo "$NEW_PID" > "$PID_FILE"
    sleep 2

    if kill -0 "$NEW_PID" 2>/dev/null; then
        echo -e "\033[32m$SERVER_NAME 服务启动成功！(PID: $NEW_PID)\033[0m"
    else
        echo -e "\033[31m$SERVER_NAME 服务启动失败，请检查日志：$LOG_FILE\033[0m"
        echo -n > "$PID_FILE"
        exit 1
    fi
}

stop_service() {
    if is_running; then
        echo "正在停止 $SERVER_NAME..."
        log_message "========== 停止 $SERVER_NAME，PID: $PID =========="

        kill "$PID" 2>/dev/null

        for i in {1..15}; do
            ! kill -0 "$PID" 2>/dev/null && break
            sleep 1
        done

        if kill -0 "$PID" 2>/dev/null; then
            echo "进程未正常退出，执行强制停止..."
            kill -9 "$PID" 2>/dev/null
        fi

        if ! kill -0 "$PID" 2>/dev/null; then
            echo -n > "$PID_FILE"
            echo -e "\033[32m$SERVER_NAME 服务停止成功！\033[0m"
        else
            echo -e "\033[31m$SERVER_NAME 服务停止失败！\033[0m"
            exit 1
        fi
    else
        echo -e "\033[33m$SERVER_NAME 服务未运行！\033[0m"
        echo -n > "$PID_FILE"
    fi
}

status_service() {
    if is_running; then
        echo -e "\033[32m$SERVER_NAME 服务运行中 (PID: $PID)\033[0m"
        echo "日志：$LOG_FILE"
    else
        echo -e "\033[33m$SERVER_NAME 服务未运行\033[0m"
    fi
}

case "$1" in
    start)
        start_service
        ;;
    stop)
        stop_service
        ;;
    restart)
        stop_service
        start_service
        ;;
    status)
        status_service
        ;;
    *)
        echo "用法：$0 {start|stop|restart|status}"
        echo "可选环境变量：INSTALL_DIR、NODE_BIN、APP_HOST、PORT"
        exit 1
        ;;
esac