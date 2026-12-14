# ==========================================
# Stage 1: Build Workspace
# ==========================================
FROM node:26-alpine@sha256:86e5f875d14818ce8131f24a3e8936c20694140045b8f03b645e60534852424e AS builder

WORKDIR /workspace

# Install build dependencies
RUN apk add --no-cache python3 make g++ openssl

# Copy root configs and workspaces package structures for cached installs
COPY package.json package-lock.json tsconfig.json turbo.json ./
COPY packages/core-types/package.json ./packages/core-types/
COPY packages/crypto-utils/package.json ./packages/crypto-utils/
COPY packages/database/package.json ./packages/database/
COPY apps/secure-gateway/package.json ./apps/secure-gateway/

# Clean install all workspaces dependencies
COPY scripts/release-npm/package.json ./scripts/release-npm/
RUN npm ci

# Copy codebase source trees
COPY packages/core-types/src ./packages/core-types/src
COPY packages/core-types/tsconfig.json ./packages/core-types/

COPY packages/crypto-utils/src ./packages/crypto-utils/src
COPY packages/crypto-utils/tsconfig.json ./packages/crypto-utils/

COPY packages/database/src ./packages/database/src
COPY packages/database/tsconfig.json ./packages/database/
COPY packages/database/prisma/schema.prisma ./packages/database/prisma/

COPY apps/secure-gateway/src ./apps/secure-gateway/src
COPY apps/secure-gateway/tsconfig.json ./apps/secure-gateway/

# Build shared library packages and gateway microservice
RUN npm run build --workspace=@fidusgate/core-types \
    && npm run build --workspace=@fidusgate/crypto-utils \
    && npm run build --workspace=@fidusgate/database \
    && npm run build --workspace=@fidusgate/secure-gateway

# Prune devDependencies to keep runtime modules minimal
RUN npm prune --omit=dev

# ==========================================
# Stage 2: Production Runtime
# ==========================================
# Use the same Alpine branch as the Node builder without shipping its package managers.
FROM alpine:3.25@sha256:69447917796609cfd4bc55d0e4989e311549510ca3c5ee4eb768e25dce5f78bc AS runner

WORKDIR /workspace

# Prisma needs OpenSSL, and the Vault and GCP providers invoke curl.
RUN apk add --no-cache openssl curl libatomic libstdc++ \
    && addgroup -g 1000 node \
    && adduser -D -u 1000 -G node node
COPY --from=builder /usr/local/bin/node /usr/local/bin/node

ENV NODE_ENV=production
ENV PORT=3001

# Copy pruned dependencies
COPY --from=builder /workspace/node_modules ./node_modules
COPY --from=builder /workspace/package.json ./package.json

# Copy compiled shared modules
COPY --from=builder /workspace/packages/core-types/package.json ./packages/core-types/
COPY --from=builder /workspace/packages/core-types/dist ./packages/core-types/dist

COPY --from=builder /workspace/packages/crypto-utils/package.json ./packages/crypto-utils/
COPY --from=builder /workspace/packages/crypto-utils/dist ./packages/crypto-utils/dist

COPY --from=builder /workspace/packages/database/package.json ./packages/database/
COPY --from=builder /workspace/packages/database/dist ./packages/database/dist

# Copy compiled gateway application
COPY --from=builder /workspace/apps/secure-gateway/package.json ./apps/secure-gateway/
COPY --from=builder /workspace/apps/secure-gateway/dist ./apps/secure-gateway/dist

# These paths are resolved from the working directory at startup.
COPY policy.cedar policy.cedarschema protect-mcp.config.json ./

# Production requires PostgreSQL. Never copy a checkout's JSON store or signer.
# Keep the default profile closed until a production OIDC verifier is available.
USER node

EXPOSE 3001

# Command execution entry point
CMD ["node", "apps/secure-gateway/dist/index.js"]
