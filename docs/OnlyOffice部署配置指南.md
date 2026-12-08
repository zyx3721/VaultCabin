# VaultCabin OnlyOffice 部署配置指南

本文档介绍如何为 VaultCabin 单独部署 OnlyOffice Document Server（下称 Document Server），为 DOC/DOCX/XLS/XLSX/PPT/PPTX 提供高保真预览和在线编辑。未部署时应用会自动回退到浏览器端基础预览，不影响文件管理、上传和分享。

本文只讲 OnlyOffice 相关部署；VaultCabin 本身的 Release 包、systemd、Nginx 与数据库部署见 [Linux 部署指南](Linux部署指南.md)。

## 1. 工作原理与配置项

### 1.1 三个应用变量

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

### 1.2 容器变量与应用的边界

不要把这些变量和应用自身的变量混在一起：

| 变量 | 读取方 | 说明 |
| --- | --- | --- |
| `ONLYOFFICE_URL` / `ONLYOFFICE_INTERNAL_URL` / `ONLYOFFICE_JWT_SECRET` | VaultCabin 应用 | 应用只读取这三个 |
| `JWT_ENABLED` / `JWT_SECRET` / `JWT_HEADER` | OnlyOffice 容器 | Document Server 的 JWT 配置 |
| `ALLOW_PRIVATE_IP_ADDRESS` | OnlyOffice 容器 | 允许从私有/内网地址拉取文档，默认 `false` |

`JWT_SECRET` 由 Compose 从应用的 `ONLYOFFICE_JWT_SECRET` 注入，两侧值必须一致；`JWT_ENABLED`、`JWT_HEADER`、`ALLOW_PRIVATE_IP_ADDRESS` 只对 Document Server 生效，写进应用 `.env` 不会改变容器行为。

官方变量名是 `ALLOW_PRIVATE_IP_ADDRESS`，不是 `ALLOW_PRIVATE_IP`。写错时不会报错，但会被静默忽略，Document Server 可能无法从 `host.docker.internal` 或其他私有 IP 拉取文档。

## 2. 前置条件

- VaultCabin 已部署并可正常访问，基础步骤见 [Linux 部署指南](Linux部署指南.md)
- 已安装 Docker Engine 20.10+ 与 Docker Compose v2 插件
- 建议 2 核 4 GB 内存以上（Document Server 自身通常占用 2 GB 左右）
- 至少 5 GB 可用磁盘（镜像与字体缓存较大）
- 一个未被占用的宿主机端口，仓库 Compose 默认使用 `8080`
- 生产环境建议准备独立子域名与 HTTPS 证书；只有一个域名时也可以使用 `/onlyoffice/` 子路径

检查 Docker：

```bash
docker --version
docker compose version
```

## 3. 方案选择

| 方案 | 适用场景 | 说明 |
| --- | --- | --- |
| 独立子域名 | 生产推荐 | 例如 `office.example.com`，与 VaultCabin 不同源，Cookie 和安全边界清晰 |
| 同域名子路径 `/onlyoffice/` | 只有一个域名/证书，或内网环境 | 需要 Nginx Virtual path 配置，见第 6 节 |
| 独立端口 | 不想加子域名，但可以开放额外端口 | 例如 `https://pan.example.com:8443`，Document Server 仍位于根路径 |
| 内网直连端口 | 仅用于临时验证 | 例如 `http://<服务器IP>:8080`，不经过 Nginx |

生产环境优先使用独立子域名；如果只能使用一个域名，按第 6 节的子路径方式配置。内网直连只建议用于首次验证，不建议长期对客户端开放。

## 4. 部署 Document Server

### 4.1 生成 JWT 密钥

使用十六进制可以避免 `$`、`#` 等字符被 Compose 或 `.env` 解析：

```bash
openssl rand -hex 32
```

### 4.2 配置应用环境变量

编辑 `/data/vaultcabin/app/.env`，先按临时直连方式写入（后续配置 Nginx 后再改 `ONLYOFFICE_URL`）：

```ini
ONLYOFFICE_URL=http://<服务器IP>:<映射端口>
ONLYOFFICE_INTERNAL_URL=http://host.docker.internal:3000
ONLYOFFICE_JWT_SECRET=替换为刚才生成的十六进制字符串
```

说明：

- `ONLYOFFICE_URL` 必须能被浏览器访问；没有域名时可以先用服务器 IP 加映射端口验证。
- 应用通过 systemd 运行时默认监听 `0.0.0.0:3000`（见 [Linux 部署指南](Linux部署指南.md) 第 8 节），Document Server 容器可以经 `host.docker.internal:3000` 回源；如果改成只监听 `127.0.0.1`，容器将无法直连 3000 端口。
- 三行变量只保留一份；修改后限制权限，并确认属主仍是运行应用的用户（本文为 `vaultcabin`）：

```bash
chmod 600 /data/vaultcabin/app/.env
```

### 4.3 获取 Compose 文件

Release 压缩包只包含应用与 `db-init`，不包含 `docker-compose.onlyoffice.yml`。从当前版本对应的仓库标签下载：

```bash
cd /data/vaultcabin
VERSION=$(tr -d '[:space:]' < VERSION)
VERSION="${VERSION#v}"
curl -fL -o docker-compose.onlyoffice.yml \
  "https://raw.githubusercontent.com/zyx3721/VaultCabin/v${VERSION}/docker-compose.onlyoffice.yml"
```

如果服务器无法访问 GitHub，也可以直接从仓库根目录复制同名文件到 `/data/vaultcabin/`。

### 4.4 Compose 关键配置

| 配置 | 说明 |
| --- | --- |
| `ports` | 容器 80 端口映射到宿主机；Nginx 的 `proxy_pass` 必须使用同一个宿主机端口。仓库默认是 `8080:80`，实际部署使用 `8088:80` 时 Nginx 就要写 `127.0.0.1:8088` |
| `JWT_ENABLED` / `JWT_SECRET` | 开启 JWT 校验，密钥由 `--env-file` 从应用 `.env` 注入；不要关闭 JWT |
| `JWT_HEADER` | JWT 使用的 HTTP 头名，默认 `Authorization`，一般不需要改 |
| `ALLOW_PRIVATE_IP_ADDRESS` | 允许 Document Server 从内网/私有地址拉取文档；变量名带 `_ADDRESS` |
| `extra_hosts` | 在容器内提供 `host.docker.internal`，便于访问宿主机；走域名回源时不是必需，但建议保留 |
| `volumes` | 持久化缓存、字体、日志与许可证；业务文件仍保存在 VaultCabin 的 `STORAGE_ROOT` |

无论使用哪种接入方式，建议把宿主机端口绑定到回环地址，例如 `127.0.0.1:8088:80`，只让本机 Nginx 访问 Document Server，避免把 Document Server 直接暴露到公网。

如果 Compose 使用目录挂载（例如 `./onlyoffice/data`），先创建目录：

```bash
mkdir -p /data/vaultcabin/onlyoffice/{data,logs}
```

如果宿主机是 RHEL/CentOS 且 SELinux 为 `Enforcing`，需要给挂载加 `:Z` 或调整目录上下文，否则容器可能无法写入 `/var/www/onlyoffice/Data`：

```bash
getenforce
```

如果 Compose 写死了 `ipam` 网段，先确认不与已有 Docker 网络或公司内网冲突；冲突时去掉 `ipam` 段，让 Docker 自动分配。

### 4.5 启动与健康检查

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

健康检查返回 `true` 表示服务就绪（端口按实际映射调整）：

```bash
curl -fsS http://127.0.0.1:8080/healthcheck && echo
# 映射到 8088 时：
# curl -fsS http://127.0.0.1:8088/healthcheck && echo
```

然后重启应用，使新的环境变量生效：

```bash
sudo systemctl restart vaultcabin
```

## 5. 接入方式一：独立子域名（生产推荐）

### 5.1 应用配置

```ini
ONLYOFFICE_URL=https://office.example.com
ONLYOFFICE_INTERNAL_URL=http://host.docker.internal:3000
ONLYOFFICE_JWT_SECRET=替换为随机十六进制字符串
```

如果 Document Server 与 VaultCabin 不在同一台宿主机，或者容器无法通过 `host.docker.internal` 回源，把 `ONLYOFFICE_INTERNAL_URL` 改为 VaultCabin 在该网络中可访问的地址。

### 5.2 Nginx 配置

先为 `office.example.com` 添加 DNS 解析，指向服务器 IP。以 Nginx 配置目录 `/usr/local/nginx/conf/conf.d/` 为例，创建 `onlyoffice.conf`：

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

`proxy_pass` 的端口必须与 Compose 的宿主机映射端口一致；仓库默认是 `8080`，如果实际映射是 `8088`，这里也要改成 `8088`。

检查并重载：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

确认 `http://office.example.com/healthcheck` 返回 `true` 后，用 certbot 申请证书并自动补充 443 配置：

```bash
sudo certbot --nginx -d office.example.com
```

如果使用已有通配符证书，则手动在 server 块中加入 `listen 443 ssl`、证书路径和 80 到 443 的跳转，并保留上面的 WebSocket 请求头。

### 5.3 更新应用配置

```ini
ONLYOFFICE_URL=https://office.example.com
```

```bash
sudo systemctl restart vaultcabin
```

说明：

- WebSocket 请求头不能省略，否则编辑器可能一直加载或无法协同保存。
- 证书必须是应用信任的证书；自签证书会导致保存时应用下载编辑结果失败，推荐使用 Let's Encrypt 等受信任证书。
- 防火墙只需放行 80/443；使用 Nginx 时不要对公网放行 Document Server 的映射端口。

## 6. 接入方式二：同域名子路径 `/onlyoffice/`（当前部署方式）

如果只有一个域名和一张证书，可以把 Document Server 挂在 VaultCabin 域名的 `/onlyoffice/` 路径下。OnlyOffice 官方支持这种 Virtual path 方式，但 Nginx 必须显式把路径前缀传给 Document Server，不能只写一个普通的 `location`。

以下以 `pan.example.com` 为例；请替换为实际域名。示例中的上游端口是 `8088`，请与实际 Compose 的宿主机映射端口保持一致。

### 6.1 地址规划

```text
浏览器
  └─ http://pan.example.com/onlyoffice/...        → Nginx → 127.0.0.1:8088（Document Server）
  └─ http://pan.example.com/...                    → Nginx → 127.0.0.1:3000（VaultCabin）

Document Server
  └─ http://pan.example.com/api/onlyoffice/...     → Nginx → 127.0.0.1:3000（VaultCabin）
```

应用配置：

```ini
ONLYOFFICE_URL=http://pan.example.com/onlyoffice
ONLYOFFICE_INTERNAL_URL=http://pan.example.com
ONLYOFFICE_JWT_SECRET=替换为随机十六进制字符串
```

关键区别：

- `ONLYOFFICE_URL` 是 Document Server 的浏览器访问地址，**必须带 `/onlyoffice`**。
- `ONLYOFFICE_INTERNAL_URL` 是 Document Server 回源 VaultCabin 的地址，**只写到应用根路径**，不要带 `/onlyoffice`；Document Server 会自行拼接 `/api/onlyoffice/file/...` 和 `/api/onlyoffice/callback/...`。
- `ONLYOFFICE_URL` 的协议必须与浏览器访问 VaultCabin 的协议一致。VaultCabin 是 HTTPS 时，这里不能写 HTTP，否则会被浏览器按混合内容拦截。

### 6.2 Nginx 配置

下面是当前部署使用的结构，保留原有 `location /`，新增 `location /onlyoffice/`：

```nginx
map $http_upgrade $onlyoffice_connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 80;
    server_name pan.example.com;

    client_max_body_size 10g;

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

    location /onlyoffice/ {
        # 末尾的 / 不能少，转发时会去掉 /onlyoffice 前缀
        proxy_pass http://127.0.0.1:8088/;

        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $onlyoffice_connection_upgrade;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # 关键：让 Document Server 生成的所有 URL 都带 /onlyoffice
        proxy_set_header X-Forwarded-Host "$http_host/onlyoffice";

        proxy_read_timeout 600s;
        proxy_send_timeout 600s;
    }
}
```

官方 Virtual path 配置可参考：[proxy-to-virtual-path.conf](https://github.com/ONLYOFFICE/document-server-proxy/blob/master/nginx/proxy-to-virtual-path.conf)。

Compose 的端口建议绑定为 `127.0.0.1:8088:80`（端口按实际映射调整），这样 Document Server 只能被本机 Nginx 访问。

配置要点：

- `proxy_pass http://127.0.0.1:8088/;` 末尾的 `/` 必须保留；写成 `http://127.0.0.1:8088` 会让 Document Server 收到 `/onlyoffice/...` 并返回 404。
- `X-Forwarded-Host` 必须包含 `/onlyoffice`。OnlyOffice 用它生成编辑器 iframe、静态资源、WebSocket 和保存回调的 URL；漏掉时常见现象是编辑器能打开但资源 404，或者保存后没有新版本。
- `X-Forwarded-Host` 只放在 `/onlyoffice/` 这个 location 内，不要放到 `server` 级别，否则 VaultCabin 的 `location /` 也会收到带路径的转发主机。
- `map` 必须在 `http` 上下文。如果 `vaultcabin.conf` 被 `nginx.conf` 的 `http` 块 include，放在文件顶部、`server` 之前即可。
- `Upgrade` / `Connection` 不能省略，否则编辑器可能一直加载。
- `client_max_body_size 10g` 在 `server` 级别设置后会被 `/onlyoffice/` 继承；如果单独建 server 块，需要单独设置。
- 如果 VaultCabin 后续启用 HTTPS，把 `listen 80` 改为 `listen 443 ssl`，配置证书，并让 `ONLYOFFICE_URL` 使用 `https://`。`X-Forwarded-Proto $scheme` 会跟随实际协议。

检查并重载：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

### 6.3 `extra_hosts` 与回源地址

采用 `ONLYOFFICE_INTERNAL_URL=http://pan.example.com` 时，Document Server 通过域名访问 VaultCabin，不依赖 `host.docker.internal`。因此 `extra_hosts` 在这种方式下**不是必需项**，但建议保留，作为域名解析或回环访问异常时的备用通道。

先在容器内验证：

```bash
docker exec vaultcabin-onlyoffice getent hosts pan.example.com
docker exec vaultcabin-onlyoffice curl -I http://pan.example.com/api/health
docker exec vaultcabin-onlyoffice curl -I http://host.docker.internal:3000/api/health
```

判断：

- 第二条返回 200：域名回源可用，保持 `ONLYOFFICE_INTERNAL_URL=http://pan.example.com`。
- 第二条失败、第三条成功：把 `ONLYOFFICE_INTERNAL_URL` 改为 `http://host.docker.internal:3000`，前提是 VaultCabin 监听 `0.0.0.0:3000` 或 Docker 网桥可达的地址。
- 两条都失败：检查 VaultCabin 的监听地址、宿主机防火墙是否允许 Docker 网桥访问 80/3000，以及域名是否只在宿主机 `/etc/hosts` 中而没有传递到容器。

如果 VaultCabin 只监听 `127.0.0.1:3000`，容器无法通过 `host.docker.internal:3000` 访问，使用域名经 Nginx 回源是更合适的方式。

### 6.4 验证

1. 健康检查返回 `true`：
   ```bash
   curl -fsS http://127.0.0.1:8088/healthcheck && echo
   ```
2. 浏览器打开 Office 文件，DevTools → Network 过滤 `onlyoffice`：
   - `/onlyoffice/web-apps/apps/api/documents/api.js` 返回 200；
   - 编辑器 iframe 和 WebSocket 正常建立；
   - 保存时出现 `/onlyoffice/cache/...` 请求。
3. 编辑保存后，文件版本历史应新增一个版本。

如果编辑器能打开但静态资源 404，优先检查 `X-Forwarded-Host` 是否带 `/onlyoffice`；如果保存时报 `[onlyoffice] 回写文件失败` 或 404，检查 Document Server 回调里的 `url` 是否带 `/onlyoffice`。

## 7. 使用 Docker Compose 部署 VaultCabin 时

VaultCabin 本身通过 `deploy/docker-compose.yml` 部署时，配置方式略有差异。以下命令在仓库根目录（即 `deploy/` 的上一级）执行，并假定 `docker-compose.onlyoffice.yml` 已放在该目录。

### 7.1 修改 `deploy/.env`

子域名方式：

```ini
ONLYOFFICE_URL=https://office.example.com
ONLYOFFICE_INTERNAL_URL=http://host.docker.internal:3000
ONLYOFFICE_JWT_SECRET=替换为随机十六进制字符串
```

同域名子路径方式：

```ini
ONLYOFFICE_URL=https://pan.example.com/onlyoffice
ONLYOFFICE_INTERNAL_URL=https://pan.example.com
ONLYOFFICE_JWT_SECRET=替换为随机十六进制字符串
```

如果 VaultCabin 仍通过 HTTP 访问，把上面两处改为 `http://`；两个地址的协议必须与浏览器访问 VaultCabin 的协议一致。

### 7.2 重建应用容器并启动 Document Server

```bash
docker compose -f deploy/docker-compose.yml up -d --force-recreate vaultcabin
docker compose --env-file deploy/.env -f docker-compose.onlyoffice.yml up -d
```

说明：

- `vaultcabin` 容器通过 `ONLYOFFICE_URL` 访问 Document Server，该地址必须从容器内可达。使用 HTTPS 域名时要保证容器能解析并访问该域名；如内网 DNS 受限，可在应用容器中增加 `extra_hosts`，把域名指向宿主机内网 IP，而不是把 `ONLYOFFICE_URL` 改成 HTTP（HTTPS 页面会拦截混合内容）。
- Document Server 通过 `ONLYOFFICE_INTERNAL_URL` 访问 VaultCabin。使用 `http://host.docker.internal:3000` 时，要求应用端口已发布到宿主机且监听 `0.0.0.0`；如果把应用端口改成只绑定 `127.0.0.1`，需要改用域名或同一 Docker 网络中的服务名。
- 修改 `deploy/.env` 后必须重建应用容器，仅重启不会加载新的环境变量。

## 8. 验证

1. Document Server 健康检查返回 `true`。
2. 在 VaultCabin 中打开一个 DOCX 或 XLSX，Office 预览应使用 OnlyOffice 而不是浏览器端基础预览。
3. 点击编辑并保存，文件版本历史中应新增一个版本。
4. 检查日志：

```bash
docker logs --tail 100 vaultcabin-onlyoffice
sudo journalctl -u vaultcabin -n 100
```

## 9. 日常运维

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

- 使用目录挂载时，`docker compose down` 不会删除 `./onlyoffice/data` 和 `./onlyoffice/logs`；如果使用命名卷，`down -v` 才会删除卷，不要随意执行。
- 业务文件保存在 VaultCabin 的 `STORAGE_ROOT`；Document Server 的数据目录只保存缓存、字体、日志和许可证。如使用商业许可证，建议备份 `onlyoffice/data`。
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

## 10. 常见问题

### Nginx 返回 502

检查：

```bash
docker compose --env-file /data/vaultcabin/app/.env \
  -f docker-compose.onlyoffice.yml ps
curl -I http://127.0.0.1:8088/healthcheck
```

常见原因是 Nginx 的 `proxy_pass` 端口与 Compose 的宿主机映射端口不一致（仓库默认 8080，实际部署可能改成了 8088），或者容器尚未启动完成、Nginx 配置尚未 reload。

### 编辑器一直加载，日志提示无法下载文档

说明 Document Server 访问不到 `ONLYOFFICE_INTERNAL_URL`。在容器内测试：

```bash
docker exec vaultcabin-onlyoffice curl -I http://pan.example.com/api/health
docker exec vaultcabin-onlyoffice curl -I http://host.docker.internal:3000/api/health
```

如果失败，依次检查：

- 应用是否监听 `0.0.0.0`，而不是仅 `127.0.0.1`；
- 域名是否能从容器内解析，是否只在宿主机 `/etc/hosts` 中；
- 宿主机防火墙是否放行 Docker 网桥到 80/3000 端口的访问；
- Docker 版本是否支持 `host-gateway`，较旧环境可把 `ONLYOFFICE_INTERNAL_URL` 改为 Docker 网桥网关地址或宿主机内网 IP。

### 编辑器能打开，但静态资源 404 或页面空白

子路径方式下，通常是 `X-Forwarded-Host` 没有带 `/onlyoffice`，或者 `proxy_pass` 末尾少了 `/`。确认 `/onlyoffice/` location 中包含：

```nginx
proxy_pass http://127.0.0.1:8088/;
proxy_set_header X-Forwarded-Host "$http_host/onlyoffice";
```

### 提示 The document security token is not correctly formed

应用与 Document Server 的 JWT 密钥不一致。确认 `docker-compose.onlyoffice.yml` 启动时使用了同一个 `--env-file`，修改密钥后重建 Document Server 并重启应用。

如果 Compose 启动时直接报 `请先在 .env 中设置 ONLYOFFICE_JWT_SECRET`，说明 `--env-file` 路径不正确，或应用 `.env` 中的变量仍处于注释状态。

### 保存后没有生成新版本

通常是保存回调不可达或回调地址缺少 `/onlyoffice` 前缀。检查 Document Server 日志是否有回调失败，以及应用日志中是否出现 `[onlyoffice] 回写文件失败`；同时确认 `X-Forwarded-Host` 带路径、`ONLYOFFICE_INTERNAL_URL` 从容器内可访问。

### 编辑器空白或控制台提示混合内容

VaultCabin 是 HTTPS，但 `ONLYOFFICE_URL` 是 HTTP。为 Document Server 配置 HTTPS，并把 `ONLYOFFICE_URL` 改为 `https://` 地址后重启应用。

### 保存时提示证书错误

应用无法信任 Document Server 的 HTTPS 证书，常见于自签证书。改用受信任证书，或在应用运行环境中显式信任该证书。

### 端口被占用

同时修改 Compose 的端口映射和 Nginx 的 `proxy_pass` 端口；`ONLYOFFICE_URL` 如果通过 Nginx 访问，通常不需要带 Document Server 的端口。修改后重新创建容器并 reload Nginx。

### 容器反复重启或内存不足

Document Server 对内存较敏感，用 `docker stats` 观察占用，必要时增加内存或交换分区。官方社区版对并发连接数也有限制，商业使用前请确认许可范围。

### 打开文档提示无法访问私有地址

确认 Compose 中的 `ALLOW_PRIVATE_IP_ADDRESS: true` 没有被删除。VaultCabin 常部署在内网，该配置允许 Document Server 从私有地址拉取文档；写成 `ALLOW_PRIVATE_IP` 会被官方镜像忽略。