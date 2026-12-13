#!/bin/bash

# VaultCabin standalone 部署在线更新脚本：
# 抓取 GitHub Release，选择版本后下载校验、停止服务、替换 app/db-init 并重启。

REPO="zyx3721/VaultCabin"
INSTALL_DIR="${INSTALL_DIR:-/data/vaultcabin}"
APP_DIR="$INSTALL_DIR/app"
DB_INIT_DIR="$INSTALL_DIR/db-init"
VERSION_FILE="$INSTALL_DIR/VERSION"
GH_PROXY_PREFIX="${GH_PROXY_PREFIX:-}"
GH_TOKEN="${GH_TOKEN:-}"
PORT="${PORT:-3000}"

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
if [ -z "${RUN_SCRIPT:-}" ]; then
    if [ -f "$INSTALL_DIR/run-vaultcabin.sh" ]; then
        RUN_SCRIPT="$INSTALL_DIR/run-vaultcabin.sh"
    else
        RUN_SCRIPT="$SCRIPT_DIR/run-vaultcabin.sh"
    fi
fi

TMP_DIR=""
CURRENT_VERSION=""
TARGET_TAG=""
TARGET_PRE="false"
APP_ASSET=""
APP_ASSET_SUFFIX=""
INIT_ASSET=""
APP_URL=""
INIT_URL=""
SUMS_URL=""
TAGS=()
PRES=()

echo_log_info() {
    echo -e "$(date +'%F %T') - [Info] $*"
}

echo_log_warn() {
    echo -e "$(date +'%F %T') - [Warn] $*"
}

echo_log_error() {
    echo -e "$(date +'%F %T') - [Error] \033[31m$*\033[0m"
    exit 1
}

cleanup() {
    case "$TMP_DIR" in
        /tmp/vaultcabin-update.*) [ -d "$TMP_DIR" ] && rm -rf "$TMP_DIR" ;;
    esac
}
trap cleanup EXIT

usage() {
    cat <<'EOF'
用法：update-vaultcabin.sh [--check|--help]

  --check   只抓取并展示可用版本，不下载、不停止服务
  --help    显示帮助

可选环境变量：
  INSTALL_DIR     安装目录，默认 /data/vaultcabin
  RUN_SCRIPT      启停脚本路径，默认 INSTALL_DIR/run-vaultcabin.sh
  PORT            健康检查端口，默认 3000
  GH_TOKEN        GitHub Token（可选，提高 API 限额）
  GH_PROXY_PREFIX GitHub 代理前缀（可选）
EOF
}

check_env() {
    [ -d "$INSTALL_DIR" ] || echo_log_error "安装目录 $INSTALL_DIR 不存在，可通过 INSTALL_DIR 指定"
    [ -d "$APP_DIR" ] || echo_log_error "应用目录 $APP_DIR 不存在，请先完成首次部署"
    [ -f "$RUN_SCRIPT" ] || echo_log_error "启停脚本不存在: $RUN_SCRIPT，可通过 RUN_SCRIPT 指定"
    command -v node >/dev/null 2>&1 || echo_log_error "系统缺少 Node.js，无法运行 standalone 应用"
    command -v curl >/dev/null 2>&1 || command -v wget >/dev/null 2>&1 || echo_log_error "系统缺少 curl 或 wget"
    command -v tar >/dev/null 2>&1 || echo_log_error "系统缺少 tar"
}

detect_arch() {
    case "$(uname -m)" in
        x86_64|amd64) APP_ASSET_SUFFIX="" ;;
        aarch64|arm64) APP_ASSET_SUFFIX="-arm64" ;;
        *) echo_log_error "当前 Release 应用包仅支持 x86_64 / arm64，当前架构: $(uname -m)" ;;
    esac
}

get_current_version() {
    if [ -s "$VERSION_FILE" ]; then
        CURRENT_VERSION=$(tr -d '[:space:]' < "$VERSION_FILE")
    elif [ -s "$APP_DIR/VERSION" ]; then
        CURRENT_VERSION=$(tr -d '[:space:]' < "$APP_DIR/VERSION")
        echo_log_info "从 $APP_DIR/VERSION 检测到当前版本 $CURRENT_VERSION"
        if echo "$CURRENT_VERSION" > "$VERSION_FILE" 2>/dev/null; then
            echo_log_info "已写入版本标记: $VERSION_FILE"
        else
            echo_log_warn "无法写入版本标记: $VERSION_FILE"
        fi
    fi
}

parse_releases() {
    grep -oE '"tag_name": *"[^"]+"|"draft": *(true|false)|"prerelease": *(true|false)' "$1" \
        | sed -E 's/^"tag_name": *"([^"]+)"/\1/; s/^"(draft|prerelease)": *(true|false)$/\2/' \
        | paste - - - \
        | awk -F'\t' '$2 == "false" {print $1 "\t" $3}'
}

fetch_all_releases() {
    local page=1 count
    local auth_args=()
    [ -n "$GH_TOKEN" ] && auth_args=(-H "Authorization: Bearer $GH_TOKEN")
    : > "$TMP_DIR/releases.txt"
    echo_log_info "正在从 GitHub 抓取 $REPO 全部版本列表..."
    while :; do
        curl -fsS --connect-timeout 10 --max-time 60 "${auth_args[@]}" \
            -H "Accept: application/vnd.github+json" \
            "https://api.github.com/repos/$REPO/releases?per_page=100&page=$page" > "$TMP_DIR/page.json" \
            || echo_log_error "获取 GitHub Release 列表失败（第 $page 页），请检查网络或稍后重试"
        count=$(grep -c '"tag_name"' "$TMP_DIR/page.json" || true)
        [ "$count" -eq 0 ] && break
        parse_releases "$TMP_DIR/page.json" >> "$TMP_DIR/releases.txt"
        [ "$count" -lt 100 ] && break
        page=$((page+1))
    done
    [ -s "$TMP_DIR/releases.txt" ] || echo_log_error "仓库 $REPO 没有已发布的版本，或响应解析失败"
}

show_version_list() {
    clear
    local total
    total=$(wc -l < "$TMP_DIR/releases.txt" | tr -d ' ')
    if [ -n "$CURRENT_VERSION" ]; then
        echo_log_info "当前系统 VaultCabin 版本为 \033[32m$CURRENT_VERSION\033[0m，可安装版本（共 $total 个）：\n"
    else
        echo_log_warn "未检测到当前版本，可安装版本（共 $total 个）：\n"
        echo_log_warn "如果已安装旧版本，可先写入版本标记，例如: echo v1.0.0 | sudo tee $VERSION_FILE\n"
    fi
    local n=0 tag pre marks
    while IFS=$'\t' read -r tag pre; do
        n=$((n+1))
        TAGS+=("$tag")
        PRES+=("${pre:-false}")
        marks=""
        [ "${pre:-false}" = "true" ] && marks="$marks \033[33m[预发布]\033[0m"
        [ "$tag" = "$CURRENT_VERSION" ] && marks="$marks \033[32m(已安装)\033[0m"
        printf "   %3s     %-12s%b\n" "$n" "$tag" "$marks"
    done < "$TMP_DIR/releases.txt"
    echo ""
}

select_version() {
    local number
    while true; do
        read -rp "请输入要安装的版本对应编号: " number
        if [ -z "$number" ]; then
            echo_log_warn "\033[33m编号不能为空，请重新输入!\033[0m"
        elif ! [[ "$number" =~ ^[0-9]+$ ]] || [ "$number" -lt 1 ] || [ "$number" -gt "${#TAGS[@]}" ]; then
            echo_log_warn "\033[33m编号不在范围内，请重新输入!\033[0m"
        else
            TARGET_TAG="${TAGS[$((number-1))]}"
            TARGET_PRE="${PRES[$((number-1))]}"
            break
        fi
    done
}

confirm_install() {
    local action="安装" tip="" yn
    [ "$TARGET_TAG" = "$CURRENT_VERSION" ] && action="重新安装"
    [ "$TARGET_PRE" = "true" ] && tip="（预发布版本，可能不稳定）"
    while true; do
        read -rp "即将${action} VaultCabin ${TARGET_TAG}${tip}，是否继续? [y/N]: " yn
        case "$yn" in
            [Yy]*) break ;;
            [Nn]*|"")
                echo_log_info "已取消本次更新"
                exit 0
                ;;
            *) echo_log_warn "\033[33m请输入 y 或 n\033[0m" ;;
        esac
    done
}

prepare_assets() {
    local ver="${TARGET_TAG#v}"
    local base="https://github.com/$REPO/releases/download/$TARGET_TAG"
    APP_ASSET="vaultcabin-${ver}${APP_ASSET_SUFFIX}.tar.gz"
    INIT_ASSET="vaultcabin-db-init-${ver}.tar.gz"
    APP_URL="${GH_PROXY_PREFIX}${base}/${APP_ASSET}"
    INIT_URL="${GH_PROXY_PREFIX}${base}/${INIT_ASSET}"
    SUMS_URL="${GH_PROXY_PREFIX}${base}/SHA256SUMS"
}

check_url() {
    local url=$1
    if command -v curl >/dev/null 2>&1; then
        curl --head --silent --fail --connect-timeout 5 -L "$url" > /dev/null
    else
        wget --spider -q --timeout=5 --tries=1 "$url"
    fi
    [ $? -ne 0 ] && echo_log_error "下载地址无效，请检查该版本发布资产是否存在: $url"
}

download_file() {
    local url=$1 dest=$2
    if command -v curl >/dev/null 2>&1; then
        curl -fL --connect-timeout 10 --retry 3 --retry-delay 2 --progress-bar -o "$dest" "$url"
    else
        wget -q --show-progress -O "$dest" "$url"
    fi
    [ $? -ne 0 ] && echo_log_error "下载失败: $url"
}

download_packages() {
    echo ""
    echo_log_info "\033[32m开始下载 VaultCabin ${TARGET_TAG} 安装包...\033[0m"
    check_url "$APP_URL"
    check_url "$INIT_URL"
    echo_log_info "下载应用包 $APP_ASSET"
    download_file "$APP_URL" "$TMP_DIR/$APP_ASSET"
    echo_log_info "下载数据库初始化包 $INIT_ASSET"
    download_file "$INIT_URL" "$TMP_DIR/$INIT_ASSET"
    echo_log_info "下载校验和文件 SHA256SUMS"
    if command -v curl >/dev/null 2>&1; then
        curl -fsSL --connect-timeout 10 --max-time 60 -o "$TMP_DIR/SHA256SUMS" "$SUMS_URL" || rm -f "$TMP_DIR/SHA256SUMS"
    else
        wget -q -T 10 -O "$TMP_DIR/SHA256SUMS" "$SUMS_URL" || rm -f "$TMP_DIR/SHA256SUMS"
    fi
    [ -s "$TMP_DIR/SHA256SUMS" ] || echo_log_warn "校验和文件不可用，将跳过完整性校验"
}

verify_packages() {
    [ -s "$TMP_DIR/SHA256SUMS" ] || return 0
    command -v sha256sum >/dev/null 2>&1 || { echo_log_warn "系统缺少 sha256sum，跳过完整性校验"; return 0; }
    local asset
    for asset in "$APP_ASSET" "$INIT_ASSET"; do
        grep "${asset}\$" "$TMP_DIR/SHA256SUMS" | (cd "$TMP_DIR" && sha256sum -c -) \
            || echo_log_error "安装包完整性校验失败: $asset"
    done
    echo_log_info "安装包完整性校验通过"
}

extract_packages() {
    echo_log_info "解压安装包"
    mkdir -p "$TMP_DIR/app" "$TMP_DIR/db-init"
    tar -xzf "$TMP_DIR/$APP_ASSET" -C "$TMP_DIR/app" --strip-components=1 || echo_log_error "应用包解压失败"
    tar -xzf "$TMP_DIR/$INIT_ASSET" -C "$TMP_DIR/db-init" --strip-components=1 || echo_log_error "数据库初始化包解压失败"
    [ -f "$TMP_DIR/app/server.js" ] || echo_log_error "应用包内未找到 server.js"
    [ -f "$TMP_DIR/db-init/db-init.mjs" ] || echo_log_error "数据库初始化包内未找到 db-init.mjs"
}

stop_service() {
    echo ""
    echo_log_info "停止 VaultCabin 服务"
    "$RUN_SCRIPT" stop
}

install_packages() {
    echo ""
    echo_log_info "替换应用目录"
    if [ -f "$APP_DIR/.env" ]; then
        cp -f "$APP_DIR/.env" "$TMP_DIR/app/.env" || echo_log_error "保留现有 .env 失败"
    fi

    rm -rf "$APP_DIR.bak"
    mv "$APP_DIR" "$APP_DIR.bak" || echo_log_error "备份旧应用失败"
    mv "$TMP_DIR/app" "$APP_DIR" || echo_log_error "替换应用目录失败"
    chown -R --reference="$APP_DIR.bak" "$APP_DIR" 2>/dev/null
    chmod --reference="$APP_DIR.bak" "$APP_DIR" 2>/dev/null

    echo_log_info "替换数据库初始化包"
    rm -rf "$DB_INIT_DIR.bak"
    [ -d "$DB_INIT_DIR" ] && mv "$DB_INIT_DIR" "$DB_INIT_DIR.bak"
    mv "$TMP_DIR/db-init" "$DB_INIT_DIR" || echo_log_error "替换数据库初始化包失败"
    [ -d "$DB_INIT_DIR.bak" ] && chown -R --reference="$DB_INIT_DIR.bak" "$DB_INIT_DIR" 2>/dev/null

    if [ -f "$VERSION_FILE" ]; then
        cp -f "$VERSION_FILE" "$TMP_DIR/VERSION.bak" || echo_log_error "备份版本标记失败"
    fi

    echo "$TARGET_TAG" > "$VERSION_FILE"
    echo_log_info "新版本文件已就绪"
}

health_check() {
    local url="http://127.0.0.1:${PORT}/api/health" i
    for i in {1..30}; do
        if command -v curl >/dev/null 2>&1; then
            curl -fsS "$url" > /dev/null 2>&1 && return 0
        else
            wget -q -T 2 -O /dev/null "$url" && return 0
        fi
        sleep 1
    done
    return 1
}

rollback() {
    echo_log_warn "新版本启动异常，正在回滚..."
    "$RUN_SCRIPT" stop
    rm -rf "$APP_DIR"
    [ -d "$APP_DIR.bak" ] && mv "$APP_DIR.bak" "$APP_DIR"
    rm -rf "$DB_INIT_DIR"
    [ -d "$DB_INIT_DIR.bak" ] && mv "$DB_INIT_DIR.bak" "$DB_INIT_DIR"
    if [ -f "$TMP_DIR/VERSION.bak" ]; then
        cp -f "$TMP_DIR/VERSION.bak" "$VERSION_FILE" 2>/dev/null || true
    elif [ -n "$CURRENT_VERSION" ]; then
        echo "$CURRENT_VERSION" > "$VERSION_FILE"
    else
        rm -f "$VERSION_FILE"
    fi
    "$RUN_SCRIPT" start
    echo_log_error "已回滚到旧版本并重启，请检查 $INSTALL_DIR/vaultcabin.log"
}

start_service() {
    echo ""
    echo_log_info "启动 VaultCabin 服务"
    "$RUN_SCRIPT" start || rollback
    sleep 2
    health_check || rollback
    rm -rf "$APP_DIR.bak" "$DB_INIT_DIR.bak"
    echo_log_info "\033[33m更新完成，当前版本: $TARGET_TAG\033[0m"
}

main() {
    case "${1:-}" in
        --help|-h)
            usage
            exit 0
            ;;
        --check)
            check_env
            detect_arch
            get_current_version
            TMP_DIR=$(mktemp -d /tmp/vaultcabin-update.XXXXXX)
            fetch_all_releases
            show_version_list
            exit 0
            ;;
        "")
            ;;
        *)
            echo_log_error "未知参数: $1（使用 --help 查看用法）"
            ;;
    esac

    check_env
    detect_arch
    get_current_version
    TMP_DIR=$(mktemp -d /tmp/vaultcabin-update.XXXXXX)
    fetch_all_releases
    show_version_list
    select_version
    confirm_install
    prepare_assets
    download_packages
    verify_packages
    extract_packages
    stop_service
    install_packages
    start_service
}

main "$@"