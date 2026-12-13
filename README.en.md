<div align="center">

<h1>VaultCabin</h1>

<p><b>Self-hosted private file platform</b> — files · team spaces · sharing · preview · editing · audit</p>

<p><a href="README.md">简体中文</a> · <b>English</b></p>

Files are scattered across shared drives, chat apps and personal computers, while versions, permissions and share links are hard to trace.  
VaultCabin brings them into one self-hosted system: a Next.js console, PostgreSQL and content-addressed storage.  
Run it locally or with Docker; files, database and sharing records stay on your own infrastructure.

<p>
  <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-16-000000?logo=next.js&logoColor=white&labelColor=1f2937" alt="Next.js 16"></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white&labelColor=1f2937" alt="React 19"></a>
  <a href="https://www.postgresql.org/"><img src="https://img.shields.io/badge/PostgreSQL-16+-4169E1?logo=postgresql&logoColor=white&labelColor=1f2937" alt="PostgreSQL"></a>
  <a href="https://www.prisma.io/"><img src="https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white&labelColor=1f2937" alt="Prisma 6"></a>
  <a href="deploy/"><img src="https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white&labelColor=1f2937" alt="Docker"></a>
</p>

<p>
  <b><a href="#preview">Preview</a></b> ·
  <a href="#what-it-does">What it does</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#tech-stack">Tech stack</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#deployment">Deployment</a> ·
  <a href="#permissions">Permissions</a> ·
  <a href="#security">Security</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#repository-layout">Repository layout</a>
</p>

</div>

---

VaultCabin is designed for private deployment. It is not a public file host: self-registration is disabled, and accounts are created by administrators or provisioned through internal authentication.

## Preview

The screenshots below come from a local demo dataset; the deployed UI may differ.

### Sign in

![Sign-in page](.github/images/login.png)

Local accounts, AD/LDAP, WeCom direct login and WeCom unified auth center (SSO) are supported. The login page shows only the authentication methods currently enabled.

### Files and team spaces

<table>
  <tr>
    <td width="50%"><img src=".github/images/my-files.png" alt="My Files" /></td>
    <td width="50%"><img src=".github/images/team-spaces.png" alt="Team spaces" /></td>
  </tr>
  <tr>
    <td align="center"><sub>My Files: list/grid views, search, sorting, drag-and-drop and bulk actions</sub></td>
    <td align="center"><sub>Team spaces: files, shares and trash isolated by role</sub></td>
  </tr>
</table>

### Favorites and recent access

<table>
  <tr>
    <td width="50%"><img src=".github/images/favorites.png" alt="Favorites" /></td>
    <td width="50%"><img src=".github/images/recent.png" alt="Recent access" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Favorites: files and folders with their team space</sub></td>
    <td align="center"><sub>Recent access: preview and download history</sub></td>
  </tr>
</table>

### Sharing and preview

<table>
  <tr>
    <td width="50%"><img src=".github/images/my-shares.png" alt="My shares" /></td>
    <td width="50%"><img src=".github/images/public-share.png" alt="Public share page" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Share management: personal and team space shares, access codes, expiry and download limits</sub></td>
    <td align="center"><sub>Public share page: browse folders, preview and download</sub></td>
  </tr>
</table>

Share links support access codes, expiry and download limits. Deleting a file or removing a space member revokes related shares, and inline previews count against limited downloads. Public share pages can browse folders, preview files and download them. Markdown, images, PDF and Office documents can be previewed in the browser.

### Trash and settings

<table>
  <tr>
    <td width="50%"><img src=".github/images/trash.png" alt="Trash" /></td>
    <td width="50%"><img src=".github/images/settings.png" alt="Settings" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Trash: isolated per space, restore or delete permanently</sub></td>
    <td align="center"><sub>Settings: appearance, profile, email and storage usage</sub></td>
  </tr>
</table>

### Admin console

![Admin overview](.github/images/admin-overview.png)

User and quota management, team space management, 7-day share visit/download trends, audit logs and authentication settings. All administrative operations require the admin role.

> Screenshots are generated from a local demo dataset. This repository contains no demo accounts, real hostnames or customer data.

## What it does

- **File management** — multi-level folders, rename, move, search, type filter, list/grid views, drag-and-drop upload, bulk operations, favorites and recent access.
- **Large transfers** — 5 MB chunks, concurrent uploads, resume, SHA-256 instant upload and content-addressed deduplication. The upload queue survives page reloads; instant upload only applies to content the user already owns, and identical content is stored once.
- **Version history** — uploads, text edits and OnlyOffice saves create new versions; versions can be restored.
- **Team spaces** — only administrators can create spaces and allocate independent capacity; supports rename, member invitations, owner/admin/editor/viewer roles, isolated files, shares and trash; set a team space as the default view when opening My Files, with automatic fallback to personal space when it is no longer accessible; invited users receive an in-app notification.
- **Sharing** — file/folder links, 4-16 character access codes, expiry, download limits and revocation; share management separates personal shares from team space shares, and space owners/admins can review and revoke shares created by members; share views and actual downloads are recorded.
- **Preview** — images, video, audio, PDF, Markdown, code and Office files. Markdown supports H1-H6, emoji shortcodes, math, syntax highlighting and source mode. PDF/images support in-app maximize.
- **Editing** — text, Markdown, code, JSON and CSV files with versioned saves. Markdown provides a split editor, scroll sync and formatting toolbar.
- **Office** — browser preview for DOCX/XLS/XLSX/PPTX; optional OnlyOffice adds high-fidelity DOC/DOCX/XLS/XLSX/PPT/PPTX preview and online editing.
- **Accounts and authentication** — username/email login, email change, AD/LDAP, WeCom direct or unified auth center, SMTP password reset. Sessions expire after 12 hours of inactivity (configurable via `SESSION_TTL_HOURS`); disabled users and password changes invalidate old sessions.
- **Admin** — users and quotas, team-space creation and capacity allocation, roles/status, audit logs, authentication settings, share trends and storage overview.
- **Trash** — soft delete, restore, permanent delete and empty trash. Permanent delete releases Blob references and the owning scope's quota (personal or team space).

It is not a backup product or a real-time collaboration suite: VaultCabin handles “files + permissions + sharing + audit”, not network scanning, endpoint monitoring or multi-user co-editing.

Shared drive vs. VaultCabin:

| Scenario | Shared drive / chat | VaultCabin |
| --- | --- | --- |
| Who changed it | Hard to trace | Audit log records actor, IP, resource and time |
| Sharing | Links and codes lost in chat | Expiry, access code and download limits in one place |
| Large files | Restart from zero after failure | Chunked resume and instant upload |
| Versions | Filename suffixes | Version history with restore |
| Team access | One folder permission for everyone | Four space roles checked per resource |
| Storage | Duplicate files everywhere | Deduplication with logical quotas |

## How it works

```text
                Browser
                  │ HTTPS
                  ▼
        ┌─────────────────────┐
        │  Nginx / reverse    │
        │  Next.js App Router │
        └──────────┬──────────┘
                   │
        ┌──────────┴──────────┐
        ▼                     ▼
  PostgreSQL            storage/blobs
  users/files/shares     content-addressed
  audit/versions         blobs
        │
        ▼
  Optional OnlyOffice Document Server
  (high-fidelity Office preview/editing)
```

- **Request flow** — pages and APIs run in Next.js Route Handlers; the service layer enforces permissions, quotas, versions and audit.
- **Data sources** — PostgreSQL stores users, metadata, shares, versions, notifications and audit logs; file bytes live under `STORAGE_ROOT` as content-addressed blobs.
- **Access control** — personal resources are scoped by `ownerId`; team spaces use `SpaceMember` roles. The UI hides unavailable actions, while APIs enforce every request.
- **Secrets** — LDAP bind passwords, WeCom secrets, unified-auth-center app secrets and SMTP passwords are encrypted with a key derived from `AUTH_SECRET` and are never returned in plaintext.
- **External services** — AD/LDAP, WeCom, SMTP and OnlyOffice are optional. Local file management keeps working when they are not configured.

## Tech stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 16 App Router |
| UI | React 19, TypeScript, Tailwind CSS 4, Lucide |
| Data | PostgreSQL, Prisma 6 |
| Authentication | jose JWT httpOnly cookies, bcryptjs, ldapts |
| Validation / data fetching | zod, SWR |
| Markdown | react-markdown, remark-gfm, remark-emoji, remark-math, KaTeX, highlight.js |
| Office preview | docx-preview, Mammoth, ExcelJS, SheetJS, pptx-preview |
| Optional high-fidelity Office | OnlyOffice Document Server |
| Build and deployment | pnpm, Docker, Docker Compose, Nginx |
| Quality | ESLint, Prettier, TypeScript |

## Quick start

Requirements: **Node.js 20.9+** (22 LTS recommended), **pnpm**, and a reachable PostgreSQL instance.

```bash
pnpm install

cp .env.example .env
# edit DB_* and AUTH_SECRET

pnpm db:setup   # first deployment: create database, generate client, push schema, seed admin
pnpm dev
```

Open `http://localhost:3000`. The seeded administrator is `admin / Admin@123`; change the password immediately.

> Run `pnpm db:setup` only once, when the database is still uninitialized. Later, `pnpm dev` / `pnpm build` regenerate Prisma Client when it is missing or `prisma/schema.prisma` is newer; you do not need to run `pnpm db:generate` on every start.
>
> Difference: `pnpm db:generate` only generates the Prisma Client code; `pnpm db:setup` is the complete first-time initialization, including database creation, client generation, schema push, and admin seed.
>
> `pnpm db:setup` creates the database and syncs the schema. `pnpm db:reset --yes` deletes all data and must only be used for an explicit reinitialization.

### Development and cleanup scripts

Besides the database and launcher scripts, `scripts/` contains manual smoke tests:

```bash
node scripts/smoke-test.mjs          # basic flows; start the app first
node scripts/smoke-test-p0p2.mjs     # favorites, filters, ZIP and related flows
```

Development caches and dependencies can be cleaned with the PowerShell script; on Windows, double-click `scripts/clean-vaultcabin.bat`:

```powershell
# Preview only
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/clean-vaultcabin.ps1 -DryRun

# Preview, then clean after confirmation
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/clean-vaultcabin.ps1

# Keep dependencies; clean caches and Prisma Client only
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/clean-vaultcabin.ps1 -SkipNodeModules
```

By default it cleans `.next`, `tsconfig.tsbuildinfo`, the contents of `storage/tmp`, `src/generated/prisma`, and `node_modules`. After removing dependencies or the Prisma Client, run:

```bash
pnpm install   # only needed when node_modules was removed
pnpm dev       # auto-generates Prisma Client when missing
```

Blobs, the database, `.env`, and application source are never removed. See [`scripts/README.md`](scripts/README.md) for details.

### Environment variables

| Variable | Description | Default |
| --- | --- | --- |
| `DB_HOST` / `DB_PORT` / `DB_NAME` | PostgreSQL connection | — |
| `DB_USER` / `DB_PASSWORD` / `DB_SSLMODE` | PostgreSQL credentials / SSL | — |
| `AUTH_SECRET` | JWT and secret-encryption key; change in production | dev placeholder |
| `SESSION_TTL_HOURS` | Session idle timeout in hours; decimals allowed | `12` |
| `STORAGE_ROOT` | Blob storage root | `./storage` |
| `MAX_UPLOAD_SIZE` | Max file size (`k/m/g/t`) | `5g` |
| `TRASH_RETENTION_DAYS` | Trash retention in days | `30` |
| `MAX_FILE_VERSIONS` | Historical versions kept per file | `20` |
| `ONLYOFFICE_URL` | Browser-accessible OnlyOffice URL | disabled |
| `ONLYOFFICE_INTERNAL_URL` | URL the OnlyOffice container uses to reach this app | disabled |
| `ONLYOFFICE_JWT_SECRET` | Shared OnlyOffice JWT secret | disabled |

## Deployment

Two supported paths: **Docker Compose** (recommended) and a **release archive**. For the full Linux deployment walkthrough (release archive + systemd + Nginx), see [docs/Linux部署指南.md](docs/Linux部署指南.md) (Chinese). Running from source is covered in the development section above.

### Option 1: Docker Compose deployment

`deploy/docker-compose.yml` starts VaultCabin and PostgreSQL together. Data lives in `deploy/PgSqlData` (database) and `deploy/CloudData/storage` (files). First deployment:

```bash
cp deploy/.env.example deploy/.env
# set DB_PASSWORD and AUTH_SECRET; keep DB_HOST=postgres when using the bundled database
docker compose -f deploy/docker-compose.yml up -d
```

Initialize an empty database once (creates the database, syncs the schema and seeds the administrator):

```bash
docker compose -f deploy/docker-compose.yml exec vaultcabin node /app/db-init.mjs
```

You can also set `RUN_DB_INIT=true` in `.env` to initialize automatically on first start; remove it and restart afterwards. The script is idempotent and skips existing databases and administrators.

To use an existing PostgreSQL instance, comment out the `postgres` service and `depends_on` in `docker-compose.yml`, then set `DB_HOST` in `.env` to the real address.

Environment variables:

| Variable | Default | Description |
| --- | --- | --- |
| `DB_HOST` / `DB_PORT` / `DB_NAME` | `postgres` / `5432` / `vaultcabin` | Bundled database connection |
| `DB_USER` / `DB_PASSWORD` / `DB_SSLMODE` | `postgres` / `replace-me` / `disable` | Database credentials and SSL |
| `DATABASE_URL` | empty | Explicit connection string, takes precedence over `DB_*` |
| `AUTH_SECRET` | empty | JWT and session encryption secret; required in production |
| `SESSION_TTL_HOURS` | `12` | Session idle timeout in hours; restart to apply |
| `STORAGE_ROOT` | `/app/storage` | Blob storage directory inside the container |
| `MAX_UPLOAD_SIZE` | `10g` | Max file size (`k/m/g/t`) |
| `RUN_DB_INIT` | `false` | Run database initialization before starting when `true` |
| `SEED_ADMIN_USERNAME` / `SEED_ADMIN_EMAIL` | `admin` / `admin@vaultcabin.local` | Initial administrator |
| `SEED_ADMIN_PASSWORD` | `Admin@123` | Initial password; change it after first sign-in |
| `ONLYOFFICE_URL` / `ONLYOFFICE_INTERNAL_URL` / `ONLYOFFICE_JWT_SECRET` | disabled | Optional OnlyOffice settings |

Back up `PgSqlData` and `CloudData/storage` together.

Service management:

```bash
docker compose -f deploy/docker-compose.yml ps
docker compose -f deploy/docker-compose.yml logs -f vaultcabin
docker compose -f deploy/docker-compose.yml restart vaultcabin
docker compose -f deploy/docker-compose.yml down
```

Upgrade:

```bash
docker compose -f deploy/docker-compose.yml pull
docker compose -f deploy/docker-compose.yml up -d
```

If a release has incompatible database schema changes, clear the target database and run the initialization again (`db-init`); the runtime image only serves the app. The v1.1.1 `defaultSpaceId` column and the v1.1.2 `file_access` table and `lastModifierName` columns are compatible changes, so clearing the database is not required: release-package and Docker deployments should run the SQL in sections 13.2, 13.3.1 and 13.3.2 of the [Linux deployment guide](docs/Linux部署指南.md) via `psql`; source deployments can run `pnpm db:push`. Team-space independent quota also requires the `space.quotaBytes/usedBytes` SQL and usage backfill in section 13.4; source deployments can run `pnpm db:push && pnpm space:quota:recalc --apply`.

Open `http://your-host:3000`. For a domain and HTTPS, reverse proxy to `127.0.0.1:3000` with `deploy/nginx.conf`.

### Option 2: Release archive

Download the matching archive from [GitHub Releases](https://github.com/zyx3721/VaultCabin/releases):

| File | Purpose |
| --- | --- |
| `vaultcabin-<version>.tar.gz` | Standalone app; run it right after extraction |
| `vaultcabin-db-init-<version>.tar.gz` | Database initialization package, run once |
| `SHA256SUMS` | Checksums |

**1. Verify**

```bash
VERSION=1.2.3
mkdir -p /data/vaultcabin && cd /data/vaultcabin
sha256sum -c SHA256SUMS
```

**2. Extract**

```bash
mkdir -p app db-init
tar -xzf vaultcabin-${VERSION}.tar.gz -C app --strip-components=1
tar -xzf vaultcabin-db-init-${VERSION}.tar.gz -C db-init --strip-components=1
```

Layout:

```text
/data/vaultcabin/
├── app/
│   ├── server.js              # standalone entry
│   ├── node_modules/          # bundled runtime dependencies
│   ├── .next/                 # server output and static assets
│   ├── public/
│   └── src/generated/prisma/  # Prisma Client and query engine
└── db-init/
    ├── db-init.mjs
    ├── schema.sql
    └── .env.example
```

**3. Configure**

```bash
cd /data/vaultcabin/app
cp .env.example .env
vim .env   # set DB_* and AUTH_SECRET at minimum; DB_HOST is the real database address (e.g. 127.0.0.1)
```

**4. Initialize the database (first deployment only)**

The init script can reuse the app's `.env`:

```bash
DB_INIT_ENV=/data/vaultcabin/app/.env node /data/vaultcabin/db-init/db-init.mjs
```

It creates the database, syncs the schema and seeds the administrator; existing databases and administrators are skipped. The default administrator is `admin / Admin@123`; override it with `SEED_ADMIN_*` and change the password after signing in.

**5. Start**

```bash
cd /data/vaultcabin/app
HOSTNAME=0.0.0.0 PORT=3000 node server.js
```

To keep it running, use systemd:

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

**6. Access**

Console: `http://your-host:3000`; health check: `GET /api/health`. For a domain and HTTPS, reverse proxy to `127.0.0.1:3000` with `deploy/nginx.conf`.

### Office high-fidelity preview and editing (optional)

The browser preview works without extra services. For legacy DOC/PPT, complete Word text boxes/WordArt, Excel styling and online Office editing, enable OnlyOffice:

```bash
# .env
ONLYOFFICE_URL=http://localhost:8080
ONLYOFFICE_INTERNAL_URL=http://host.docker.internal:3000
ONLYOFFICE_JWT_SECRET=replace-with-a-random-secret

pnpm onlyoffice:up
```

OnlyOffice requires Docker and additional memory. Without it, previews fall back to the browser engine. For server deployment and Nginx reverse proxy (including the same-domain `/onlyoffice/` subpath), see the [OnlyOffice deployment and configuration guide](docs/OnlyOffice部署配置指南.md).

## Permissions

| Identity | Permissions |
| --- | --- |
| Personal space | Files owned by the current user (`ownerId`) |
| Space owner | Full space operations, members, space trash |
| Space admin | Space files and member management |
| Space editor | Upload, edit, move and delete; cannot manage members |
| Space viewer | Browse, preview and download; read-only |
| Administrator | Admin console, users, quotas, audit and authentication settings |

All resource APIs enforce scope in the service layer. Hiding UI entries is a UX optimization, not a security boundary.

## Security

- Passwords use bcrypt; JWT is stored in an httpOnly, SameSite=Lax cookie.
- Share access codes are bcrypt-hashed; share access JWTs last 1 day.
- Audit logs record actor, IP, user agent, resource and time; passwords, tokens and access codes are never logged.
- Upload sizes, chunk indexes, MIME types and Range requests are validated.
- Unknown content types are forced to download with `X-Content-Type-Options: nosniff`.
- Production must change `AUTH_SECRET`, enable HTTPS, restrict database and `storage/` permissions, and keep off-site backups.

## API

Except for public sharing and login endpoints, APIs require a session cookie. Main groups:

- `/api/auth/*` — login, session refresh, email, password, WeCom, unified auth center
- `/api/files/*`, `/api/folders/*` — files, folders, versions (list, restore, history download/delete, oldest pruned per `MAX_FILE_VERSIONS`), preview, download, text editing; folder creation accepts `/` or `\` in the name to create nested folders
- `/api/uploads/*` — chunked upload init, chunks, complete and cancel
- `/api/share/*`, `/api/shares/*` — public sharing and share management (`GET /api/shares` and space share lists support `page/pageSize` and return view counts and last-access time; `PATCH /api/shares/:id` renews, changes the download limit, resets the count or regenerates the access code; `DELETE /api/shares/:id` is allowed for the creator, the owning space's owner/admin or a system admin)
- `/api/spaces/*` — team spaces and members (regular users cannot create spaces; `GET /api/spaces` returns accessible spaces with quota usage and the current default space; member lists support `page/pageSize`; `PATCH /api/spaces/default` sets or clears the default space, with `null` meaning personal space; `GET /api/spaces/:id/members/candidates?query=` suggests registered users while inviting members; `GET /api/spaces/:id/shares` lets space owners/admins review all shares in the space; `POST /api/spaces/:id/leave` lets non-owner members leave a space; `DELETE /api/spaces/:id` is owner-only and permanently removes the space content)
- `/api/notifications/*` — in-app notifications (share downloads, team space invitations, etc.; supports per-item read/delete, mark-all-read and clear)
- `/api/trash/*` — trash (`GET /api/trash` supports `page/pageSize` and returns original path, retention days and purge time; expired content is lazily purged based on `TRASH_RETENTION_DAYS`; supports restore, purge, empty and batch operations)
- `/api/admin/*` — user and space lists (paginated/searchable with `page/pageSize/q`), team space creation and independent quota management (`POST /api/admin/spaces`, `PATCH /api/admin/spaces/:id`), global share governance (`GET /api/admin/shares` with pagination, view/download stats), audit (filters, field-selected export as XLSX/XLS/CSV/TXT, clear by current filters), authentication settings, overview
- `/api/onlyoffice/*` — OnlyOffice config, source file fetch and save callback
- `GET /api/health` — health check

## Database

PostgreSQL is the single source of truth; the Prisma schema is at `prisma/schema.prisma`.

| Domain | Tables |
| --- | --- |
| Users and auth | `User`, `ExternalIdentity`, `AuthProviderConfig`, `PasswordResetToken` |
| Files and storage | `File`, `Folder`, `Blob`, `FileVersion`, `UploadSession`, `FileAccess` |
| Team spaces | `Space`, `SpaceMember` |
| Sharing and notifications | `Share`, `Notification` |
| Audit and favorites | `AuditLog`, `Favorite` |

The schema is created by initialization (`pnpm db:push` / `db-init`); this project does not maintain incremental migrations. Upgrade SQL for existing databases is listed in section 13 of the [Linux deployment guide](docs/Linux部署指南.md); only incompatible schema changes require clearing the database and re-initializing, so back up PostgreSQL and `storage/` first.

## FAQ

**What if the administrator password is lost?**

Use another administrator to reset it from the admin console. If no other administrator exists, use a controlled database maintenance procedure to generate a new bcrypt hash and update `User.passwordHash`. Back up the database first; do not run unverified SQL on production.

**Do I need to re-enter a share code after refreshing?**

No. A successful verification stores the access token in the current tab's `sessionStorage` for 1 day. Closing the tab requires entering the code again.

**Why does Office preview differ from desktop Office?**

Browser preview is a lightweight parser; complex text boxes, WordArt and legacy DOC/PPT are limited. Enable OnlyOffice for high-fidelity output.

**Where is the upload size limit?**

`MAX_UPLOAD_SIZE` in `.env`; the reverse proxy's `client_max_body_size` must be at least the frontend chunk size.

**How long do sessions last?**

Login sessions expire after 12 hours of inactivity (set by `SESSION_TTL_HOURS`); share access tokens last 1 day. Password changes and administrator-disabled accounts invalidate old sessions immediately.

**How should data be backed up?**

Back up PostgreSQL and `STORAGE_ROOT` together. Backing up only the database loses the actual files.

## Repository layout

```text
VaultCabin/
├── src/
│   ├── app/                 pages and Route Handlers
│   │   ├── (auth)/          login, password reset, SSO callback
│   │   ├── (main)/          authenticated pages and admin
│   │   ├── s/[token]/       public share page
│   │   └── api/             backend APIs
│   ├── components/          files / share / admin / settings / spaces / ui
│   ├── lib/                 API client, types, formatting
│   └── server/              auth, http, services, storage
├── prisma/                  schema and seed
├── deploy/                  Dockerfile, Compose, Nginx, entrypoint
├── patches/                 pnpm dependency patches (sharp download source)
├── scripts/                 database, smoke-test and cache-cleanup scripts
├── verchanglog/             release notes
├── .github/workflows/       CI/CD
├── README.md                Chinese documentation
└── README.en.md             English documentation
```

## Documentation

| Document | Contents |
| --- | --- |
| [Quick start](#quick-start) | Local setup, database initialization and login |
| [Deployment](#deployment) | Docker Compose, release archive and OnlyOffice |
| [Linux deployment guide](docs/Linux部署指南.md) | Release archive, systemd, Nginx, backup and upgrade (Chinese) |
| [OnlyOffice deployment and configuration guide](docs/OnlyOffice部署配置指南.md) | Document Server deployment, subdomain/subpath reverse proxy and troubleshooting (Chinese) |
| [Core feature logic](docs/核心功能逻辑说明.md) | Storage quota, space governance, user deletion, copy and upload rules (Chinese) |
| [Permissions](#permissions) | Personal space, team spaces and administrator |
| [Security](#security) | Authentication, audit, storage and backups |
| [中文 README](README.md) | Chinese documentation |

## Releases

| Version | Date | Changelog |
| ------- | ---- | --------- |
| [v1.2.3](verchanglog/v1.2.3.md) | 2026-12-13 | Native arm64 release package, architecture-aware updater and pinned pnpm version |
| [v1.2.2](verchanglog/v1.2.2.md) | 2026-12-09 | Idle session timeout, `SESSION_TTL_HOURS` configuration and expired-session prompt |
| [v1.2.1](verchanglog/v1.2.1.md) | 2026-12-09 | Multi-level folder paths, multi-select member invitations, unified pagination and UI width fixes |
| [v1.2.0](verchanglog/v1.2.0.md) | 2026-12-09 | Independent team-space quota and admin-only creation, share/trash/version/notification governance, four-format audit export and UI polish |
| [v1.1.2](verchanglog/v1.1.2.md) | 2026-12-08 | Per-user recent access, last modifier column, extensionless text preview and user edit fix |
| [v1.1.1](verchanglog/v1.1.1.md) | 2026-12-08 | Default space preference, update-script version detection and deployment docs |
| [v1.1.0](verchanglog/v1.1.0.md) | 2026-12-08 | HTTP copy compatibility, member invite suggestions and notifications, team share governance |
| [v1.0.0](verchanglog/v1.0.0.md) | 2026-12-08 | Initial public release (VaultCabin) |

## Acknowledgements

Thanks to the following open-source projects and communities:

- [Next.js](https://nextjs.org/) — React full-stack framework with App Router and server rendering
- [React](https://react.dev/) — UI library
- [Tailwind CSS](https://tailwindcss.com/) — utility-first CSS framework
- [Prisma](https://www.prisma.io/) — TypeScript ORM and database toolkit
- [PostgreSQL](https://www.postgresql.org/) — relational database
- [react-markdown](https://github.com/remarkjs/react-markdown) — Markdown renderer for React
- [KaTeX](https://katex.org/) — math typesetting
- [highlight.js](https://highlightjs.org/) — syntax highlighting
- [docx-preview](https://github.com/VolodymyrBaydalka/docxjs) — Word document preview in the browser
- [Mammoth](https://github.com/mwilliamson/mammoth.js) — DOCX to HTML conversion
- [ExcelJS](https://github.com/exceljs/exceljs) — Excel read/write library
- [SheetJS](https://sheetjs.com/) — spreadsheet data parsing
- [pptx-preview](https://github.com/pipipi-pikachu/pptx-preview) — PowerPoint preview in the browser
- [OnlyOffice Document Server](https://www.onlyoffice.com/) (optional) — online Office editing and collaboration

## License

Released under the [MIT License](LICENSE): use, copy, modify, merge, publish, distribute, sublicense and sell freely, as long as the copyright and licence notice are kept in all copies or substantial portions.

## Contact

- **Email**: 416685476@qq.com
- **GitHub Issues**: [zyx3721/VaultCabin/issues](https://github.com/zyx3721/VaultCabin/issues)
- **Project home**: [github.com/zyx3721/VaultCabin](https://github.com/zyx3721/VaultCabin)

---

**⭐ If this project helps you, a star is appreciated!**