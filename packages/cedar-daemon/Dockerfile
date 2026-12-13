# Multi-stage Docker build for high-performance Rust-native Cedar Daemon
FROM rust:slim@sha256:34fb2f168c432d421a09883c663b275b33cbb30f6b18642fbd09a684c6546d0e AS builder
WORKDIR /usr/src/cedar-daemon

# Copy cargo manifest and sources from workspace context
COPY packages/cedar-daemon/Cargo.toml packages/cedar-daemon/Cargo.lock ./
COPY packages/cedar-daemon/src ./src

# Build for release
RUN cargo build --release --locked

# Keep glibc stack reporting for Cedar evaluation on the main thread.
FROM cgr.dev/chainguard/wolfi-base:latest@sha256:bfabb3bc945076de490603cd5bd0592c5cc1ae32b5f98450816754a08bd0ab3b
RUN apk add --no-cache libgcc
WORKDIR /app
COPY --from=builder /usr/src/cedar-daemon/target/release/cedar-daemon /app/cedar-daemon

# Copy policy.cedar and policy.cedarschema from the workspace root context
COPY policy.cedar /app/policy.cedar
COPY policy.cedarschema /app/policy.cedarschema

# Retain the loopback default. A non-loopback bind requires CEDAR_DAEMON_TOKEN.
USER 65532:65532
EXPOSE 50051
CMD ["/app/cedar-daemon"]
