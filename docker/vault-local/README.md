# Optional local Vault build

The default development service uses the signed HashiCorp Vault 2.2.2 executable. The optional override builds an **unsigned, locally modified** community server with the production UI and full plugin registry. Use only with disposable development data. Keep this image private. Never use it for production or durable signing keys.

## Switch builds

Recreating this in-memory server loses Transit keys and configuration. Receipts signed with an earlier key cannot be verified using a newly generated key of the same name. Preserve any needed evidence before switching. Both services bind only to host loopback and use development fixture credentials.

A cold build needs Docker Compose with BuildKit, network access for public dependencies, several minutes and several gigabytes of free space. Run from the repository root.

```sh
FIDUSGATE_LOCAL_VAULT=1 docker compose -f docker-compose.yml -f docker/vault-local/docker-compose.vault-local.yml up -d --build vault
```

The explicit override and build flag select the separate local tag. To return to the vendor executable, run `docker compose up -d --build vault` without the override. Run `bash scripts/vault-init.sh` once after starting either fresh development server.

## Source and compatibility

The [Vault 2.2.2 revision](https://github.com/hashicorp/vault/commit/c56e7e670bd8c79104c27b6c10138226538a6db2) is checksum-pinned. The recipe uses Go 1.27.5, Node 24.24.0 and frozen UI dependencies. It updates OpenTelemetry, Go network and cryptography libraries and the JWT plugin. The image reports `2.2.2+local.dev`. The compiler, Node, package stores and intermediate vendor executable stay in build stages.

- [Okta changes](okta.patch) migrate callers to SDK 6.1.7, handle both pending MFA response shapes, require explicit success and reject malformed group pages.
- [Snowflake changes](snowflake-v2.patch) adapt the [0.17.1 plugin](https://github.com/hashicorp/vault-plugin-database-snowflake/tree/v0.17.1) to driver 2.2.0. Ambiguous or conflicting legacy connection options can now be rejected. The plugin is a modified local module. A scanner may report `./snowflake` without a release number. Review upstream advisories separately.

The [Vault BUSL-1.1 license](https://github.com/hashicorp/vault/blob/v2.2.2/LICENSE) applies to this modified build. Both `/LICENSE.txt` and `/usr/share/doc/vault/LICENSE.txt` contain the full terms. The plugin retains MPL-2.0 and the Okta and Snowflake SDKs retain their upstream licenses. See `/usr/share/doc/vault/` for these files and notices. Its `changes/` directory records the plugin origin, source differences, manifest checksums and Go binary metadata.

Before upgrading, verify new release and dependency digests, review both patches and regenerate the before/after file lists from the eight named sources in Dockerfile order. Rebuild without cache and scan the final image. Compare plugin names, CLI, UI bundles and Transit behavior with the signed version. Retest group pagination, pending and rejected MFA, and database configuration and credential lifecycle. Synthetic checks do not establish live account compatibility. Earlier parallel UI builds were unstable on ARM64, so this recipe uses one worker. Prefer a supported signed release once available.

## Repeat the SDK checks

The build runs both test suites before packaging. To rerun just the verification target with Buildx and an existing builder cache, use the following command from the repository root.

```sh
docker buildx build --progress=plain --target verified --no-cache-filter verified --output=type=cacheonly docker/vault-local
```

The test step has networking disabled. [Okta tests](tests/okta/compat_test.go) use a synthetic HTTP transport and the real SDK. The [runner](tests/okta/verify-okta.sh) extracts the patched MFA, group and request code into a temporary package with minimal Vault type definitions. [Snowflake tests](tests/snowflake/migration_test.go) exercise driver configuration with a temporary key, strict revocation settings and credential operations against an in-memory SQL test driver. The tests do not contact either service. None of these fixtures ship in the runtime image.
