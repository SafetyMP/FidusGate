# Rebuild the upstream gosu 1.20 sources with an updated toolchain and x/sys.
FROM --platform=$BUILDPLATFORM golang:1.26.12-alpine@sha256:d8fb4fff81351d1107e8cf6e1e542e556dcb78bb55e70631c65813e4a4e685dd AS gosu-build
WORKDIR /build
ENV GOTOOLCHAIN=local CGO_ENABLED=0
COPY go.mod go.sum ./
RUN sha256sum go.mod go.sum > /tmp/checksums \
 && go mod download \
 && go mod verify \
 && sha256sum -c /tmp/checksums

ARG TARGETARCH
ARG TARGETVARIANT
RUN set -eu; \
    export GOOS=linux GOARCH="$TARGETARCH" GOPROXY=off; \
    if [ "$TARGETARCH" = arm ] && [ -n "$TARGETVARIANT" ]; then export GOARM="${TARGETVARIANT#v}"; fi; \
    go build -trimpath -mod=readonly -o /out/gosu github.com/tianon/gosu; \
    mkdir -p /out/licenses; \
    go version -m /out/gosu > /out/licenses/build-info.txt; \
    cat /out/licenses/build-info.txt; \
    cp "$(go env GOROOT)/LICENSE" /out/licenses/go.LICENSE; \
    cp "$(go env GOROOT)/PATENTS" /out/licenses/go.PATENTS; \
    for module in github.com/tianon/gosu github.com/moby/sys/user golang.org/x/sys; do \
        dir="$(go list -m -f '{{.Dir}}' "$module")"; \
        cp "$dir/LICENSE" "/out/licenses/${module##*/}.LICENSE"; \
        if [ -f "$dir/PATENTS" ]; then cp "$dir/PATENTS" "/out/licenses/${module##*/}.PATENTS"; fi; \
    done

FROM postgres:19-alpine@sha256:5ff02674c0b20dbb699e58729e56619dec69c9f3f691f303b629c0326f552c89
COPY --from=gosu-build --chmod=0755 /out/gosu /usr/local/bin/gosu
COPY --from=gosu-build /out/licenses/ /usr/local/share/doc/gosu/
RUN gosu --version && gosu nobody true && test "$(gosu postgres id -u)" = "$(id -u postgres)"
