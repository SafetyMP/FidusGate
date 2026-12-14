# FidusGate

FidusGate is a TypeScript reference gateway for the Model Context Protocol (MCP). It checks supported tool calls against Cedar policies using a Rust service, signs decisions with Ed25519 and provides a React console for inspecting receipts. A separate read-only reviewer compares decision records with a specific Git revision and its approvals.

**Development only.** [Production startup is blocked](docs/guides/getting-started.md#production-startup) while authentication is incomplete. The gateway only checks requests routed through it. A valid signature establishes integrity against a key. It cannot identify the key owner or prove a tool ran.

> **[Try the business demo · Should Maya approve the scheduling fix?](https://safetymp.github.io/FidusGate/#/case)**
> A fictional team bundles a fix with a change to its AI assistant’s permissions. Compare the cost of holding up dispatch with the risk of giving the assistant more authority. Your decision stays in the simulation.

## Follow a tool call

The browser exercise verifies synthetic signatures locally with Web Crypto. It never calls the gateway, evaluates Cedar or deploys a change. The steps below describe the gateway itself.

| Step | Implementation |
| --- | --- |
| Authorize | [MCP dispatch](apps/secure-gateway/src/mcp-server.ts) sends the request to the [Rust daemon](packages/cedar-daemon/src/main.rs) for evaluation against [policy.cedar](policy.cedar). The [gateway](apps/secure-gateway/src/cedar-remote.ts) denies malformed replies. |
| Record | [Signing and verification](packages/crypto-utils/src/index.ts) handle receipt integrity. The [database package](packages/database/src/index.ts) supports local JSON and PostgreSQL. |
| Inspect | The [connected console](apps/admin-dashboard/src/connected/) uses the [gateway API](apps/secure-gateway/src/index.ts) to inspect decisions. For an independent review, [import local evidence](docs/guides/protected-change-review.md) and trace the [revision checks](apps/admin-dashboard/src/demo/release-review/review.ts). |

## Policy files

Keep [the policy](policy.cedar), [its schema](policy.cedarschema) and [gateway configuration](protect-mcp.config.json) together. The [validator](scripts/cedar-validate.sh) reads the policy and schema from the root. With the Cedar CLI installed, run `REQUIRE_CEDAR_CLI=true ./scripts/cedar-validate.sh` to require validation.

## Build and test

Use Node.js 22 and npm 10.9.2 in a fresh checkout. These checks build the gateway and test the signing library and dashboard without Docker.

```sh
npx --yes npm@10.9.2 ci
npm run build --workspace packages/core-types
npm test --workspace packages/crypto-utils
npm run build --workspace packages/database
npm run build --workspace apps/secure-gateway
npm test --workspace apps/admin-dashboard
```

[Start the gateway and console](docs/guides/getting-started.md#start-the-gateway) on a private development machine. To evaluate policies, run the [Cedar service](docs/guides/getting-started.md#run-cedar-for-gateway-policy-decisions) from the repository root with Rust and Cargo installed.

```sh
cargo test --locked --manifest-path packages/cedar-daemon/Cargo.toml
cargo run --locked --release --manifest-path packages/cedar-daemon/Cargo.toml
```

Run `./scripts/harness/verify.sh` with Docker in a disposable checkout. Gateway tests can reset local data.

[Documentation](docs/README.md) · [Architecture](docs/reference/architecture.md) · [Contributing](.github/CONTRIBUTING.md) · [Support](.github/SUPPORT.md) · [Security](.github/SECURITY.md) · [Code of conduct](.github/CODE_OF_CONDUCT.md) · [Changelog](CHANGELOG.md) · [Apache 2.0](LICENSE)
