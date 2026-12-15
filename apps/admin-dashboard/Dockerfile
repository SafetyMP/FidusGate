# ==========================================
# Stage 1: Build Workspace
# ==========================================
FROM node:26-alpine@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e AS builder

WORKDIR /workspace

# Copy root configs and workspaces package structures for cached installs
COPY package.json package-lock.json tsconfig.json turbo.json ./
COPY packages/core-types/package.json ./packages/core-types/
COPY packages/crypto-utils/package.json ./packages/crypto-utils/
COPY apps/admin-dashboard/package.json ./apps/admin-dashboard/

# Clean install workspaces dependencies
COPY scripts/release-npm/package.json ./scripts/release-npm/
RUN npm ci

# Copy codebase source trees
COPY packages/core-types/src ./packages/core-types/src
COPY packages/core-types/tsconfig.json ./packages/core-types/

COPY packages/crypto-utils/src ./packages/crypto-utils/src
COPY packages/crypto-utils/tsconfig.json ./packages/crypto-utils/

# The opt-in demo references three data-only Lean outputs checked by TypeScript.
COPY apps/secure-gateway/src/cedar-reply-facts.ts ./apps/secure-gateway/src/
COPY apps/secure-gateway/src/receipt-submission.generated.ts ./apps/secure-gateway/src/
COPY packages/database/src/receipt-coverage.ts ./packages/database/src/

COPY apps/admin-dashboard/src ./apps/admin-dashboard/src
COPY apps/admin-dashboard/build ./apps/admin-dashboard/build
COPY apps/admin-dashboard/tsconfig.json ./apps/admin-dashboard/
COPY apps/admin-dashboard/vite.config.ts ./apps/admin-dashboard/
COPY apps/admin-dashboard/index.html ./apps/admin-dashboard/

# Build shared library packages and compile Vite React production bundle
RUN npm run build --workspace=@fidusgate/core-types \
    && npm run build --workspace=@fidusgate/crypto-utils \
    && npm run build --workspace=@fidusgate/admin-dashboard

# ==========================================
# Stage 2: Production Nginx Server
# ==========================================
FROM nginx:alpine@sha256:15306c4d74667b1bc983f3683fd35331b2eceb1325c860df6905b568b3a0ebbb AS runner

# Apply the security patches released since this Nginx image was built.
RUN apk upgrade --no-cache

# Copy compiled static Vite assets to Nginx html root
COPY --from=builder /workspace/apps/admin-dashboard/dist /usr/share/nginx/html

# Copy custom Nginx configuration supporting SPA routing fallbacks and API proxying
COPY apps/admin-dashboard/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
