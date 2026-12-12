############################
# 1) dependencies
############################
FROM node:22-bookworm-slim AS deps

WORKDIR /app

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
ENV PRISMA_SKIP_POSTINSTALL_GENERATE=true

# 构建依赖源，可在 CI 或本地通过 --build-arg 覆盖
ARG NPM_REGISTRY=https://registry.npmmirror.com

# 升级 pnpm 时同步 .github/workflows/ci.yml 的 version
ARG PNPM_VERSION=12.26.0

RUN npm install -g "pnpm@${PNPM_VERSION}" --registry="${NPM_REGISTRY}" \
  && apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
RUN pnpm config set registry "${NPM_REGISTRY}" \
  && pnpm install --frozen-lockfile

############################
# 2) builder
############################
FROM node:22-bookworm-slim AS builder

WORKDIR /app

ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH

ARG NPM_REGISTRY=https://registry.npmmirror.com
ARG PNPM_VERSION=12.26.0

RUN npm install -g "pnpm@${PNPM_VERSION}" --registry="${NPM_REGISTRY}" \
  && apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# 构建期占位值，运行期由 deploy/.env 或容器环境变量覆盖
ENV DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/vaultcabin?schema=public"
ENV AUTH_SECRET="vaultcabin-build-placeholder"

RUN pnpm exec prisma generate \
  && pnpm build \
  && pnpm exec prisma migrate diff \
       --from-empty \
       --to-schema-datamodel prisma/schema.prisma \
       --script > /app/schema.sql \
  && pnpm exec esbuild scripts/db-init.mjs \
       --bundle --platform=node --format=esm --target=node20 \
       --external:pg-native \
       --banner:js='import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' \
       --outfile=/app/db-init.mjs \
  && node scripts/prepare-standalone.mjs .next/standalone

############################
# 3) runtime
############################
FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV TZ=Asia/Shanghai

RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates curl tzdata \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=builder /app/.next/standalone/server.js /app/server.js
COPY --from=builder /app/.next/standalone/package.json /app/package.json
COPY --from=builder /app/.next/standalone/node_modules /app/node_modules
COPY --from=builder /app/.next/standalone/.next /app/.next
COPY --from=builder /app/.next/static /app/.next/static
COPY --from=builder /app/public /app/public
COPY --from=builder /app/src/generated /app/src/generated
COPY --from=builder /app/db-init.mjs /app/schema.sql ./
COPY deploy/entrypoint.sh /entrypoint.sh

RUN sed -i 's/\r$//' /entrypoint.sh \
  && chmod +x /entrypoint.sh \
  && mkdir -p /app/storage

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --retries=3 \
  CMD curl -fs http://127.0.0.1:3000/api/health || exit 1

ENTRYPOINT ["/entrypoint.sh"]
