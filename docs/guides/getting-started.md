# Getting started

Choose the setup that fits your job:

- [Walk through Maya’s case](https://safetymp.github.io/FidusGate/#/case) for a no-install stakeholder walkthrough.
- [Review local evidence](protected-change-review.md) for a read-only browser workflow without a gateway.
- Use the steps below only to run the separate gateway-connected console with local development data.

## Requirements

- Node.js 22 and npm 10.9.2, matching CI.
- Git and a fresh local checkout.
- Rust/Cargo only if running the Cedar daemon natively.
- Docker for the sandbox and full repository verification harness. It is not needed to browse the console or verify seeded receipts.

Run all commands from the repository root unless stated otherwise. Use a dedicated development checkout: gateway tests and administrator reset operations can change its local datastore. Keep the development stack on a trusted local machine; the gateway HTTP listener is not restricted to loopback by its current startup code. Do not expose it as a public service.

## Install and build

```sh
git clone https://github.com/SafetyMP/FidusGate.git
cd FidusGate
npx --yes npm@10.9.2 ci
npm run build --workspace=@fidusgate/core-types
npm run build --workspace=@fidusgate/crypto-utils
npm run build --workspace=@fidusgate/database
npm run build --workspace=@fidusgate/secure-gateway
```

These targeted builds prepare the connected console’s backend dependencies without invoking the Docker-based Cedar build. `npm run build` builds all workspaces and requires Docker. `npm run bootstrap` additionally generates illustrative WASM files, installs local Git hooks, runs `npm ci`, and audits drift; it is optional for this console walkthrough. The generated WASM files are not a Cedar engine.

## Start the gateway

These steps assume a fresh checkout and a dedicated local shell with `DATABASE_URL`, `MASTER_PRIVATE_KEY_HEX` and `MASTER_PUBLIC_KEY_HEX` unset. If you have existing data, follow [the backup and signer checks](../reference/development-receipt-seeds.md#before-restarting-an-existing-checkout) first. Preserve your original configuration.

In the first terminal, generate a development bootstrap key and launch from the repository root:

```sh
export NODE_ENV=development
export FIDUSGATE_RUNTIME=demo
export FIDUSGATE_BOOTSTRAP_KEY="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))")"
printf 'Development bootstrap key: %s\n' "$FIDUSGATE_BOOTSTRAP_KEY"
node apps/secure-gateway/dist/index.js
```

Copy the displayed key for local sign-in, and keep it private; do not include it in screenshots or bug reports. This key can mint any of the development roles; it is not an end-user production credential. The gateway creates a per-checkout JWT secret when `JWT_SECRET` is unset and uses locally stored development signing keys. Never commit the generated key or data files.

The default gateway API is on port **3001**, with metrics on loopback port **3002**. The local JSON datastore is under `packages/database/data/`. On first startup the gateway creates a private signing pair in `test-keys.json` there. The bootstrap key used for sign-in cannot recover that pair. A configured PostgreSQL URL selects a different persistence path.

## Start the console

In a second terminal at the repository root:

```sh
npm run dev --workspace=@fidusgate/admin-dashboard -- --host 127.0.0.1
```

Open [http://localhost:3000](http://localhost:3000). In **Development gateway session**, enter a local email identifier, choose a role, and enter the bootstrap key from the gateway terminal. The key and issued bearer token remain in browser memory.

On a fresh JSON store, **Decisions** displays three signed development examples. Their reasons say no tool was executed. Check **Gateway chain check**, open a decision, then select **Verify this receipt** to check its signature separately. Existing stores are preserved, including intentionally empty stores; they are not automatically reseeded.

`npm run dev` is the repository’s aggregate Turbo development command, but it does not build all shared dependencies or start Cedar. The explicit commands above also keep the gateway working directory and environment clear. After changing gateway TypeScript, rebuild that workspace and restart its process.

## Run Cedar for gateway policy decisions

The console can display records and verify receipts without Cedar. Supported MCP tool authorization calls use the separately running Rust daemon. An unreachable daemon denies by default; do not enable a fallback simply to make a check appear green.

With Rust/Cargo installed, start it in a third terminal at the repository root:

```sh
cargo test --locked --manifest-path packages/cedar-daemon/Cargo.toml
cargo run --locked --release --manifest-path packages/cedar-daemon/Cargo.toml
```

The daemon listens on `127.0.0.1:50051` by default and reads `policy.cedar` and `policy.cedarschema`. The gateway defaults to `http://localhost:50051/authorize`. Set `CEDAR_DAEMON_URL=http://127.0.0.1:50051/authorize` before launching the gateway if localhost resolution requires an explicit IPv4 address. Use the final endpoint directly. The gateway does not follow redirects and treats redirects and HTTP 4xx responses as denials.

Keep the default loopback binding for local development. The daemon maps `CEDAR_DAEMON_BIND=localhost` to `127.0.0.1`. A non-loopback address or any other hostname requires a nonblank `CEDAR_DAEMON_TOKEN` before the daemon can listen. Configure the same secret in both processes and restart them after changes. Both trim surrounding whitespace. The gateway sends the token in `X-Cedar-Daemon-Token`, and a configured daemon rejects missing or incorrect tokens on `/authorize` with HTTP 401. The `/health` endpoint remains unauthenticated. Keep the plain HTTP listener private.

The daemon validates the policy and request against the schema. The gateway sends an empty string for an inactive requirement. With the supplied policy, that allows ordinary reads while blocking writes to source directories. A depleted subagent budget blocks both.

An HTTP 200 response from `/authorize` can carry a denial. The gateway requires an explicit `allow` with an empty `diagnostics.errors` array. Invalid context, a policy/schema mismatch or an evaluation error produces a denial even when the development fallback is enabled. The native tests exercise the repository policy in process. They do not check networking, container setup or tool execution.

The connected policy simulator includes a TypeScript permit/forbid subset. It is not a replacement for the Rust Cedar engine on the enforcement path. Sandbox execution has additional Docker/runtime requirements; a reachable gateway or daemon does not establish sandbox readiness.

## Local Vault isolation

The optional Compose development service uses the signed Vault executable by default. Connect from the host through `http://127.0.0.1:8200`. Vault uses a separate project network from PostgreSQL. This removes direct access from the database network and still permits outbound connections. The same limits of two CPUs and 2 GiB of memory apply to the [unsigned local override](../../docker/vault-local/README.md).

These limits bound resource use on the host. They cannot fix affected dependencies or keep the in-memory service available after memory exhaustion. Use disposable data only. Applying a Compose change can recreate Vault and invalidate existing signing keys. Preserve any needed evidence first. Confirm that signatures verify against the intended Transit key, since local development can fall back to a local signer on transport failure.

## Production startup

**The gateway refuses production startup.** Either `NODE_ENV=production` or `FIDUSGATE_RUNTIME=production` selects this profile. The [production authentication guard](../../apps/secure-gateway/src/production-auth.ts) refuses startup even with OIDC settings because the OIDC BFF/JWKS verifier is unavailable. Keep the guard in place.

The [production prerequisites](../../apps/secure-gateway/src/production-profile.ts) include PostgreSQL, OIDC configuration, KMS configuration and a separate matching Ed25519 session signer supplied through `MASTER_PRIVATE_KEY_HEX` and `MASTER_PUBLIC_KEY_HEX`. The production gateway requires a nonblank `CEDAR_DAEMON_TOKEN` even for the default localhost endpoint. Production never uses the local signer cache. Meeting these prerequisites cannot enable production authentication.

For Vault Transit, configure `VAULT_ADDR`, `VAULT_TOKEN` and `KMS_KEY_ID` together. The crypto library no longer supplies a token or assumes a local Vault address. Missing settings stop Vault signing and verification before a request is sent. For an offline development session, leave all provider variables unset. Development transport failures can use local keys and will log a warning. Production rejects these failures.

## Common setup problems

| Symptom | Check |
| --- | --- |
| Token minting returns 503 | Set `FIDUSGATE_BOOTSTRAP_KEY` in the gateway process environment and restart it. |
| Sign-in returns 403 | Enter the same bootstrap key used by that gateway. |
| Gateway unavailable | Confirm port 3001 is free and the gateway is running; inspect its terminal output. |
| Authorization denies while the console loads | Start the Cedar daemon and inspect the decision reason. Unavailability must remain a denial. |
| Startup reports a retired or workspace-local signer | Preserve the existing store and follow [signer recovery](../reference/development-receipt-seeds.md#retired-development-key). The gateway never replaces a rejected key. |
| Chain check fails on an old checkout | Read [development receipt seed repair](../reference/development-receipt-seeds.md). Repair only recognizes the exact historical placeholder set and preserves a backup; do not reset unknown evidence. |
| Build fails at Cedar Docker task | Use the targeted builds above for console exploration, or install/start Docker for the full harness. |
| Production startup refuses | See [production startup](#production-startup) for the authentication guard and configuration requirements. |

The Vite proxy can target nondefault local ports with `FIDUSGATE_API_TARGET` and `FIDUSGATE_METRICS_TARGET`. See [connected-console controls](../reference/connected-console.md) for session behavior and polling.

## Next steps

- [Architecture](../reference/architecture.md): source map, receipt semantics, and enforcement boundaries.
- [Static demo build](github-pages-demo.md): build and preview the browser-only experience.
- [Contributing](../../.github/CONTRIBUTING.md): appropriate checks and pull request expectations.
- [Security policy](../../.github/SECURITY.md): private vulnerability reports.
