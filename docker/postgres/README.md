# Local PostgreSQL image

Compose builds this image for local PostgreSQL 16. It retains the [official image](https://github.com/docker-library/postgres) entrypoint, volume path, initialization hooks and server configuration. It replaces only the `gosu` executable that the entrypoint uses to switch to the database account, and adds the rebuild's license texts and build metadata under `/usr/local/share/doc/gosu`.

The builder uses unmodified [gosu 1.20](https://github.com/tianon/gosu/releases/tag/1.20) source at [commit 29b939aa](https://github.com/tianon/gosu/commit/29b939aa5bd4dc588af765b8248f6e39150d2565). The Go module version encodes that commit because upstream uses a tag without the Go version prefix. The build updates the compiler and `golang.org/x/sys` while keeping the upstream command interface and static linking. It verifies the module graph against `go.sum`, retains Go build information and symbols, and performs the compilation with module downloads disabled.

## Build and check

The first build needs BuildKit, registry access and access to the Go module proxy. From the repository root, run the following for a local check without publishing any port.

```sh
docker build -t postgres-local-check ./docker/postgres
docker run --rm --network none --entrypoint gosu postgres-local-check --version
docker run --rm --network none --entrypoint gosu postgres-local-check postgres id
```

After a pin change, rebuild the database service with `docker compose build` before starting the stack. For an alternative Compose file, pass the same `-f` option when building and starting it. Back up persistent volumes before upgrades. A PostgreSQL major version change requires its own data migration plan.

## Maintenance

Review the upstream tag, commit and module path before changing the tool requirement. Keep [Go checksum database verification](https://go.dev/ref/mod#authenticating) enabled when refreshing the lock. Use `go mod tidy` and `go mod verify` in this directory with the pinned toolchain. Review any extra dependencies and include their licenses. Recheck both target architectures, the account switch, database startup and restart on disposable storage, and scan the resulting runtime images. Retire this local rebuild when the official image provides an equivalent maintained helper.
