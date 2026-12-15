# Local development only. This builds a modified, unsigned Vault under BUSL-1.1.
# The full license is retained in /LICENSE.txt and /usr/share/doc/vault/LICENSE.txt.
FROM golang:1.27.5-bookworm@sha256:d4287285014a0f2664e06158c254c19ac707abbdc2120e66cf6a5b6b6d29ed8f AS source
ADD --checksum=sha256:2c550697a748b7308289f415f43dc8f1150ec66274a19d553345821f9de20a78 https://codeload.github.com/hashicorp/vault/tar.gz/c56e7e670bd8c79104c27b6c10138226538a6db2 /vault.tar.gz
WORKDIR /src
RUN tar -xzf /vault.tar.gz --strip-components=1
ENV GOWORK=off CGO_ENABLED=0 GOTOOLCHAIN=local GOMAXPROCS=4 GOPROXY=https://proxy.golang.org

FROM node:26.15.0-bookworm@sha256:b355f0cc26c413eda7a4e04be3d14a992b5aa37ee2a5d772f626f01f77c47255 AS ui
WORKDIR /src/ui
COPY --from=source /src/ui ./
ENV CI=true NODE_OPTIONS=--max-old-space-size=4096
RUN corepack enable && test "$(pnpm --version)" = 10.22.0
# The release lockfile pins four GitHub commits without archive integrity.
RUN sed -i \
    -e '/88a1cc1ba34a40ab694fc52f8ea5243e5ff6930d}/s|{tarball:|{integrity: sha512-xX1wVI1SNWEG4Nmeywo73lhefZf6LBIBvVBeYrRcdsPmuAmfolQwlmRg/c9xjMr94tEkO4iesSfjM0AzeyZHAA==, tarball:|' \
    -e '/5ebad6f345c38d45461676c7a298a0b61be4a39d}/s|{tarball:|{integrity: sha512-G3Rs6Xbn8UXNJznKcEUn9kA6CTvyU2xdmZkEUJniSO9mLmBuMmBEhLJXIblYiOPjcO8l5YuiKDq/r49R6IvStA==, tarball:|' \
    -e '/1c0ff776a61f09121d1ea69ce16e4653da5e1efa}/s|{tarball:|{integrity: sha512-Rm87BsYdlZBYt/SdYq/ADmBpR7PsxIi1seuxaCsFuLIkr8c5ME7fdi9aRfwUFvbFMQStRu12BDfl9hs92EPY1A==, tarball:|' \
    -e '/dda14187aace0d73ecdb6a55beac2194a3aec01b}/s|{tarball:|{integrity: sha512-eWJWfepwFfIGhm/KlHpsKGZwl5uHnzAVWTYbRZQgqAes0MoR1Fa5uZ/1nwEgIXL6j1D2qYaoi1IGBNdqNMNpdQ==, tarball:|' \
    pnpm-lock.yaml && \
    echo "132cfa9a80a20a0d838d9878f79677120204646f40e4e1037e6b87380be018c3  pnpm-lock.yaml" | sha256sum -c -
# Use the digest-pinned Node security release. Prevent pnpm from silently
# installing the older 24.19.0 runtime declared in the upstream project.
RUN test "$(node -v)" = v24.24.0 && \
    node -e 'const p = require("./package.json"); p.engines.node="24.24.0"; delete p.devEngines.runtime; require("fs").writeFileSync("package.json", JSON.stringify(p,null,2))' && \
    sed -i -e '/^      node:$/,+2d' -e '/^  node@runtime:24[.]19[.]0:/,/^$/d' pnpm-lock.yaml && \
    echo "4b68a5ce22ccfcab033bf596576d0c440815ea8654c81ce717fc5c7e206ff883  pnpm-lock.yaml" | sha256sum -c - && \
    pnpm install --frozen-lockfile --ignore-scripts && \
    test ! -e node_modules/.bin/node
# Generate the locked client explicitly while package scripts are offline.
ENV JOBS=1 UV_THREADPOOL_SIZE=1
RUN --network=none pnpm install --offline --frozen-lockfile && pnpm exec node -e 'console.log(process.version); require("node:assert/strict").equal(process.version,"v24.24.0")' && \
    PATH="/src/ui/node_modules/.bin:$PATH" npm --prefix node_modules/@hashicorp/vault-client-typescript run build && \
    npm rebuild node-sass
RUN --network=none pnpm run build && test -s ../http/web_ui/index.html && \
    test -s ../http/web_ui/sw.js && ls ../http/web_ui/assets/*.js >/dev/null
FROM scratch AS web
COPY --from=ui /src/http/web_ui /web_ui

FROM source AS deps
RUN go mod edit \
    -require=github.com/hashicorp/vault-plugin-auth-jwt@v0.27.4 \
    -require=go.opentelemetry.io/otel@v1.47.0 \
    -require=go.opentelemetry.io/otel/sdk@v1.47.0 \
    -require=go.opentelemetry.io/otel/trace@v1.47.0 \
    -require=go.opentelemetry.io/otel/metric@v1.47.0 \
    -require=go.opentelemetry.io/otel/sdk/metric@v1.47.0 \
    -require=golang.org/x/net@v0.64.0 \
    -require=golang.org/x/crypto@v0.60.0
RUN go list -mod=mod -deps -f '{{.ImportPath}} {{join .Imports " "}}' . > /resolved && \
    go mod verify && \
    ! grep 'golang.org/x/crypto/openpgp' /resolved

FROM deps AS migrated
RUN echo "053633d35a46d548604a79bf745a840cf78341bde8c558eb9bc80447f24a3e12  go.mod" | sha256sum -c - && \
    echo "76e6361fa3ba2d00c6a41de82e8841d8b323afb509a63002a07e47e6680175e3  go.sum" | sha256sum -c -

# Resolve the released Okta and Snowflake major versions in a separate local
# module. Record the original plugin version and the explicit local replacement.
RUN --network=none set -eu; \
    grep -Fx 'github.com/hashicorp/vault-plugin-database-snowflake v0.17.1 h1:SniuhfROuwQ5CNsQvUrChAGXS2LDl7NjMgChXcAuo8g=' go.sum; \
    cp -R /go/pkg/mod/github.com/hashicorp/vault-plugin-database-snowflake@v0.17.1 ./snowflake; \
    chmod -R u+w ./snowflake; \
    go mod edit -replace=github.com/hashicorp/vault-plugin-database-snowflake=./snowflake \
      -droprequire=github.com/okta/okta-sdk-golang/v5 -droprequire=github.com/go-jose/go-jose/v3 \
      -droprequire=github.com/snowflakedb/gosnowflake -require=github.com/snowflakedb/gosnowflake/v2@v2.2.0 \
      -require=github.com/okta/okta-sdk-golang/v6@v6.1.7; \
    (cd snowflake && go mod edit -droprequire=github.com/snowflakedb/gosnowflake \
      -require=github.com/snowflakedb/gosnowflake/v2@v2.2.0)
# Verify all eight original and migrated files, including the upstream tests.
COPY okta.patch snowflake-v2.patch /changes/
RUN --network=none set -eu; \
    files="vault/login_mfa.go builtin/credential/okta/backend.go builtin/credential/okta/path_config.go builtin/credential/okta/backend_test.go snowflake/connection_producer.go snowflake/connection_producer_test.go snowflake/snowflake.go snowflake/snowflake_test.go"; \
    sha256sum /changes/*.patch > /changes/patches.sha256; \
    sha256sum $files > /changes/before.sha256; \
    echo "a8bb5bc6bea21736caa6143d4354e7299321411f0b70ca292b21644c1919d280  /changes/before.sha256" | sha256sum -c -; \
    git apply --whitespace=error --unidiff-zero /changes/okta.patch; \
    git apply --whitespace=error --unidiff-zero --directory=snowflake /changes/snowflake-v2.patch; \
    sha256sum $files > /changes/after.sha256; \
    echo "80b31c0e3dbd9dae72c7a0eeff42708e7c411c1d4602c78e3caa25f58b9908e3  /changes/after.sha256" | sha256sum -c -

RUN go list -mod=mod -deps -f '{{.ImportPath}} {{join .Imports " "}}' . > /resolved && \
    go mod verify && sha256sum go.mod go.sum snowflake/go.mod > /changes/modules.sha256 && \
    grep -Fx 'github.com/okta/okta-sdk-golang/v6 v6.1.7 h1:LVOCEfR/oFDLOm2/DDRFdfSoi2Yfa5UTs2rU9zyKrfg=' go.sum && \
    grep -Fx 'github.com/snowflakedb/gosnowflake/v2 v2.2.0 h1:zm0fhoAknhZ+DZ9crMGbIrTxFZhS2yVlPbJ6EqjyWdE=' go.sum && \
    ! grep -E 'github.com/go-jose/go-jose/v3|github.com/snowflakedb/gosnowflake( |$)|golang.org/x/crypto/openpgp' /resolved

FROM migrated AS build
RUN --network=none echo "9f0d59f66ef37f2c8979a57d24e319dec6e8a52ebd18125f45f6a1ac4d495952  go.mod" | sha256sum -c - && \
    echo "950147806c219d0fa062136f8499dcb2f88ca24ce63cbabe2057c8ef7b323a74  go.sum" | sha256sum -c - && \
    echo "04012566acc1bb6c6f967e02bcf45499a76f1d340afd93ddbcaf50635532c676  snowflake/go.mod" | sha256sum -c -
COPY --from=web /web_ui ./http/web_ui
RUN --network=none --mount=type=cache,id=vault-next-cache,target=/root/.cache/go-build \
    go build -mod=readonly -buildvcs=false -tags ui -ldflags "\
      -X github.com/hashicorp/vault/version.GitCommit=c56e7e670bd8c79104c27b6c10138226538a6db2+CHANGES \
      -X github.com/hashicorp/vault/version.BuildDate=2026-11-11T18:53:02Z \
      -X github.com/hashicorp/vault/version.Version=2.2.2 \
      -X github.com/hashicorp/vault/version.VersionMetadata=local.dev" -o /out/vault . && \
    go version -m /out/vault > /changes/build-info.txt && cat /changes/build-info.txt && \
    sha256sum /out/vault && /out/vault version
RUN --network=none mkdir -p /docs/vault-plugin-database-snowflake /docs/okta-sdk-golang /docs/gosnowflake && \
    cp snowflake/LICENSE /docs/vault-plugin-database-snowflake/ && \
    cp /go/pkg/mod/github.com/okta/okta-sdk-golang/v6@v6.1.7/LICENSE /go/pkg/mod/github.com/okta/okta-sdk-golang/v6@v6.1.7/NOTICE.md /docs/okta-sdk-golang/ && \
    cp /go/pkg/mod/github.com/snowflakedb/gosnowflake/v2@v2.2.0/LICENSE /docs/gosnowflake/ && \
    cp -R /changes /docs/ && \
    grep -F 'github.com/hashicorp/vault-plugin-database-snowflake v0.17.1 ' go.sum > /docs/changes/plugin-origin.txt

# Test the patched sources with the same module graph and no account access.
FROM build AS verified
COPY tests/okta/compat_test.go tests/okta/verify-okta.sh /checks/
COPY tests/snowflake/migration_test.go /src/snowflake/
RUN --network=none --mount=type=cache,id=vault-next-cache,target=/root/.cache/go-build \
    sh /checks/verify-okta.sh && \
    GOPROXY=off go test -mod=readonly -count=1 -timeout=60s -v \
      snowflake/snowflake.go snowflake/connection_producer.go \
      snowflake/connection_producer_test.go snowflake/migration_test.go && \
    sha256sum /out/vault

# Keep the upstream runtime and its license, with local development binary.
FROM hashicorp/vault:2.2.2@sha256:dfa48c2fa2b0099ccb47681ec5c4804bf5aec9d6879ecfee07ad4b92a5427ad6 AS layout
USER root
ARG FIDUSGATE_LOCAL_VAULT
RUN test "$FIDUSGATE_LOCAL_VAULT" = 1 && apk upgrade --no-cache && \
    echo "45f5550c3bf6df29cd3bd8811857dcd8fbb266d319736a11939c32b60d67da64  /usr/share/doc/vault/LICENSE.txt" | sha256sum -c -
COPY --from=verified /out/vault /bin/vault
COPY --from=source /src/LICENSE /LICENSE.txt
COPY --from=build /docs/ /usr/share/doc/vault/

# Preserve the complete updated filesystem and package inventory. Avoid
# shipping the original executable in a lower, otherwise unused image layer.
FROM scratch AS local
COPY --from=layout / /
ENV NAME=vault
LABEL name="Vault" version="2.2.2+local.dev" \
      revision="c56e7e670bd8c79104c27b6c10138226538a6db2" \
      release="c56e7e670bd8c79104c27b6c10138226538a6db2+CHANGES" \
      org.opencontainers.image.source="https://github.com/SafetyMP/FidusGate" \
      org.opencontainers.image.base.name="docker.io/hashicorp/vault:2.2.2" \
      org.opencontainers.image.base.digest="sha256:dfa48c2fa2b0099ccb47681ec5c4804bf5aec9d6879ecfee07ad4b92a5427ad6" \
      org.opencontainers.image.licenses="BUSL-1.1" \
      org.opencontainers.image.description="Local development build with dependency updates. Private and unsigned. See /LICENSE.txt."
WORKDIR /
USER vault
VOLUME ["/vault/logs", "/vault/file"]
EXPOSE 8200
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["server", "-dev"]
