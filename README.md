# FidusGate

FidusGate is a TypeScript reference gateway for the Model Context Protocol (MCP). It checks supported tool calls against Cedar policies using a Rust service, signs decisions with Ed25519 and provides a React console for inspecting receipts. A separate read-only reviewer compares decision records with a specific Git revision and its approvals.

**Development only.** [Production startup is blocked](docs/guides/getting-started.md#production-startup) while authentication is incomplete. The gateway only checks requests routed through it. A valid signature establishes integrity against a key. It cannot identify the key owner or prove a tool ran.

> **[Try the business demo · Should Maya approve the scheduling fix?](https://safetymp.github.io/FidusGate/#/case)**
> A fictional team bundles a fix with a change to its AI assistant’s permissions. Compare the cost of holding up dispatch with the risk of giving the assistant more authority. Your decision stays in the simulation.

[Try the workflows](#try-the-workflows) · [Build and test](#build-and-test) · [Start the console](#start-the-connected-console) · [Choose a role](#choose-a-role) · [Connect a client](#connect-an-mcp-client) · [Export a PR snapshot](#export-a-release-review-snapshot) · [Feature map](#feature-map) · [Verification and delivery](#verification-and-delivery) · [Architecture diagram](docs/reference/architecture.md#runtime-map)

## Follow a tool call

The [dashboard entry point](apps/admin-dashboard/src/main.tsx) selects a build mode. The default console connects to the gateway. The static exercise verifies synthetic signatures locally with Web Crypto and uses three generated rule tables. It never calls the gateway, evaluates Cedar or deploys a change. The [readiness interpreter](apps/admin-dashboard/src/lib/readiness.ts) is shared. One build supplies authenticated API data and the other supplies fictional examples.

| Step | Implementation |
| --- | --- |
| Authorize | [MCP dispatch](apps/secure-gateway/src/mcp-server.ts) sends the request to the [Rust daemon](packages/cedar-daemon/src/main.rs) for evaluation against [policy.cedar](policy.cedar). The [gateway](apps/secure-gateway/src/cedar-remote.ts) denies malformed replies. |
| Record | [Signing and verification](packages/crypto-utils/src/index.ts) handle receipt integrity. The [database package](packages/database/src/index.ts) supports local JSON and PostgreSQL. |
| Inspect | The [connected console](apps/admin-dashboard/src/connected/) uses the [gateway API](apps/secure-gateway/src/index.ts) to inspect decisions. For an independent review, [import local evidence](docs/guides/protected-change-review.md) and trace the [revision checks](apps/admin-dashboard/src/demo/release-review/review.ts). |

### Policy files

Keep [the policy](policy.cedar), [its schema](policy.cedarschema) and [gateway configuration](protect-mcp.config.json) together. The [validator](scripts/cedar-validate.sh) reads the policy and schema from the root. With the Cedar CLI installed, run `REQUIRE_CEDAR_CLI=true ./scripts/cedar-validate.sh` to require validation.

## Try the workflows

In the browser demo above, **Technical · Explore FidusGate** opens four paths. All four use fictional evidence and leave the dispatch decision intact.

| Start here | What to try | Expected result |
| --- | --- | --- |
| **Agent readiness** | Select the schema and security results. Choose **Detailed · 900 tokens** and request 300 more. Inspect the request as Auditor, then switch to Admin and approve it. | The tracker now passes at exactly 1,300 tokens used. The sandbox stays paused. Only the admin example can reveal masked history. **Reset practice** lets you compare the brief report without changing dispatch. |
| **Inspect signatures** | Compare the forwarded copy with the archive. Select the original and rerun. | The changed copy fails the browser signature check. The two original copies match. Neither result identifies who changed the file. |
| **Explore 22 features** | In **Receipts & storage**, compare Enforce and Observe with a signed allow and a current denial. Next add a legacy row to a valid PostgreSQL segment. | The rule changes from reject to record-only. The separate chain example reports unverifiable history. No receipt is stored. |
| **Practice reviews** | Select **Compare journals**, then **Matching journal**. Compare a request mismatch, investigate the ticket, trace file history or test pilot costs. | The matching journal establishes the denial. Execution, approval and attribution still need their own evidence. **Return to dispatch** resumes the same case. |

The [practice case](apps/admin-dashboard/src/demo/release-review/ReadinessPractice.tsx) models roles and token costs locally. Its [tests](apps/admin-dashboard/src/demo/release-review/ReadinessPractice.test.tsx) cover evidence changes, budget decisions, role visibility and reset. No session or privileges are issued.

## Build and test

Use Node.js 22 and npm 10.9.2. Run commands from the root of a fresh development checkout. These checks build the gateway and test the signing library and dashboard without Docker.

```sh
npx --yes npm@10.9.2 ci
npm run build --workspace packages/core-types
npm test --workspace packages/crypto-utils
npm run build --workspace packages/database
npm run build --workspace apps/secure-gateway
npm test --workspace apps/admin-dashboard
```

## Start the connected console

**Terminal 1 · gateway.** Use a private machine and a clean development shell without database, signing-key or KMS overrides. The HTTP listener can accept connections beyond loopback. Keep the bootstrap key private because it can issue every development role. For an existing checkout, read the [backup and signer checks](docs/reference/development-receipt-seeds.md#before-restarting-an-existing-checkout) first.

```sh
export NODE_ENV=development FIDUSGATE_RUNTIME=demo
export FIDUSGATE_BOOTSTRAP_KEY="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64url"))')"
printf 'Development bootstrap key %s\n' "$FIDUSGATE_BOOTSTRAP_KEY"
node apps/secure-gateway/dist/index.js
```

The [gateway](apps/secure-gateway/src/index.ts) defaults to port **3001** and serves metrics on **127.0.0.1:3002**. The fresh JSON store under `packages/database/data/` creates its own development signing keys. The bootstrap key is for sign-in only.

**Terminal 2 · dashboard.** Start the default [Vite console](apps/admin-dashboard/vite.config.ts) with `VITE_FIDUSGATE_DEMO` unset.

```sh
npm run dev --workspace apps/admin-dashboard -- --host 127.0.0.1
```

Open [the console on port 3000](http://127.0.0.1:3000/). **Decisions** opens first. Enter a local email and the printed key under **Development gateway session**, then select **Sign in as auditor**. On a fresh local store, inspect a signed example and choose **Verify this receipt**, then **Verify signature**. The first action loads the original JSON. The second submits it to the configured gateway. Compare its signature result with the separate **Gateway chain check**.

**Terminal 3 · optional Cedar service.** Browsing seeded receipts works without Cedar. To evaluate supported tool requests, start the [Rust service](docs/guides/getting-started.md#run-cedar-for-gateway-policy-decisions) on its default **127.0.0.1:50051** with Cargo installed.

```sh
cargo test --locked --manifest-path packages/cedar-daemon/Cargo.toml
cargo run --locked --release --manifest-path packages/cedar-daemon/Cargo.toml
```

For an offline comparison, run both dry runs after the gateway build. With the supplied policy and default principal, the documentation read returns `ALLOW` and the protected policy write returns `DENY`. Neither command performs the operation. The [CLI](scripts/dry-run-policy.js) uses the TypeScript subset with local tracker state or example defaults.

```sh
npm run policy:dry-run -- --tool read_file --path README.md
npm run policy:dry-run -- --tool write_file --path policy.cedar
```

<details>
<summary><strong>Run the static exercise locally</strong> · browser verification without a gateway</summary>

After installing dependencies and building core types, use the commands below. Open the printed preview address under `/FidusGate/`. The build flag selects the [static entry](apps/admin-dashboard/src/ReceiptConsole.tsx). The default build expects a gateway. See [Pages deployment and acceptance checks](docs/guides/github-pages-demo.md#build-and-preview).

```sh
VITE_FIDUSGATE_DEMO=true npm run build --workspace apps/admin-dashboard -- --base=/FidusGate/
npm run preview --workspace apps/admin-dashboard -- --host 127.0.0.1 --base=/FidusGate/
```

</details>

## Choose a role

From **Decisions**, select **Operations → Agent readiness** in the sidebar or **Agent readiness** in the mobile navigation. Review the requirement, delivery checks, planning budget and sandbox breaker. Choose **Open Governance** to investigate a gap. Passing tracker checks grant no authority to execute tools. Use **Disconnect session** before changing roles.

| Development role | Workflows to try |
| --- | --- |
| Auditor | Review receipts and readiness, compare draft simulations in **Policy playground** and inspect compliance records in **Forensics**. |
| Developer | Inspect readiness, submit development transactions and request budget extensions in **Governance**. Permitted **Sandbox** operations require the isolated runtime and applicable approvals. |
| Admin | Open **Agent readiness → Review quarantine records** for read-only history. Review budget requests and breaker controls in **Governance**. Applying a policy requires separate confirmation. |

See [session and role tests](apps/admin-dashboard/src/connected/ConnectedApp.test.tsx) and [setup troubleshooting](docs/guides/getting-started.md#common-setup-problems). Production authentication remains unavailable.

<details>
<summary><strong>Operator walkthroughs</strong> · compare a policy, follow a budget request and inspect the audit trail</summary>

- **Policy playground · auditor or admin.** Choose **Read documentation**, inspect the principal, arguments and evaluation context, then **Evaluate against active policy**. Loading an example alone runs nothing. Compare **Change a protected policy**, then enable the draft option and evaluate again. Saved results describe the last evaluation. The simulator uses a TypeScript subset. **Apply to active policy** is a separate confirmed admin write.
- **Governance · developer to admin.** On a disposable gateway, enter a positive increase and reason under **Request Budget Extension**. Choose **Submit Extension Request**. Check the queue before and after a separate admin approves or rejects the request. Only approval increases capacity. Compare **Agent readiness** to see which other gates still need review.
- **Transactions · developer or admin.** Use fictional parties, amount and currency. Submit once and inspect the returned transaction ID, masking feedback and ledger status. This writes a development record. It moves no funds.
- **Forensics · auditor or admin.** Search the command timeline by actor or log ID. Compare denied calls with allowed calls that failed during execution. Verify the original receipt separately. The compliance export and the unsigned governance snapshot are different artifacts.
- **Sandbox · isolated development runtime.** Inspect each playbook and its role requirements first. Connected operations can change data, issue commands or trigger configured alerts. Drift review, patch application, restoration and reset have separate consequences. Do not use a live datastore for experiments.

</details>

## Connect an MCP client

| Transport | Start and inspect | Tool scope |
| --- | --- | --- |
| Local stdio | In a separate disposable checkout with the same build, launch `node apps/secure-gateway/dist/index.js --mcp` from the repository root. Send `initialize`, `notifications/initialized` and `tools/list` through the client. | All seven operations are listed. Only stdio accepts `write_file`, `patch_file` and `submit_ibp_synthesis`. Synthesis is outside the six-tool Cedar receipt path. |
| Streamable HTTP | Use the gateway’s `POST /mcp` with a developer or admin bearer token. For `server/discover` and `tools/list`, supply `MCP-Protocol-Version: 2026-07-28` and a matching `Mcp-Method`. A named call also needs a matching `Mcp-Name`. | The HTTP tool set is `read_file`, `list_directory`, `search_code` and `execute_command`. The three stdio-only operations return HTTP 405. Discovery alone grants no permission. |

[Transport reference](docs/reference/mcp-2026-07-28-migration.md) · [Request validation](apps/secure-gateway/src/mcp-http.ts) · [Protocol tests](apps/secure-gateway/src/mcp-protocol.test.ts)

<details>
<summary><strong>Gateway service paths and configuration</strong> · what each client observes</summary>

| Interface | Expected behavior and limits |
| --- | --- |
| Health, roles and polling | `GET /health` reports service state. `POST /api/auth/token` uses the development bootstrap key to issue a role-specific bearer. A signed-in console polls protected records. A 401 ends its session. Disconnect clears browser state while previously submitted work can continue. WebSockets require authenticated clients. |
| Agent status and planning | `GET /api/status/agent-readiness` reports tracker facts. `/api/plm` handles requirements, drift and feedback. `/api/ibp` tracks synthesis and extension requests. `POST /api/orchestration/route-model` returns a model recommendation based on remaining budget and task complexity. It makes no model call. |
| Authorization and evidence | `POST /api/authorize` evaluates a request. `GET /api/receipts`, `POST /api/receipts/verify` and `GET /api/receipts/verify-chain` address different questions. Check the decision, signature and chain individually. An unknown issuer or absent execution record needs independent evidence. |
| Investigations | Administrators can inspect `GET /api/quarantine` from Agent readiness. Dossiers, interviews and quarantine changes stay in the admin API. Optional interview and policy providers require separate configuration. |
| Development ports | Set `PORT` and `METRICS_PORT` before starting the gateway. For nondefault endpoints, match the dashboard’s `FIDUSGATE_API_TARGET` and `FIDUSGATE_METRICS_TARGET`. The container proxy keeps metrics private. |
| Cedar | Point `CEDAR_DAEMON_URL` at the final `/authorize` endpoint. If the daemon uses a token, configure matching `CEDAR_DAEMON_TOKEN` values in both processes. Use the default loopback binding. A missing daemon denies by default. |

</details>

## Export a release review snapshot

The separate [protected-change reviewer](docs/guides/protected-change-review.md#use-your-own-records) accepts a GitHub snapshot as pasted JSON. With Python 3 and an authenticated GitHub CLI, run the [read-only exporter](scripts/export-release-review.py) with the repository, PR number and protected file path. This example prints the selected patch and review metadata to the terminal.

```sh
python3 scripts/export-release-review.py SafetyMP/FidusGate 183 README.md
```

In the static build, open `#/release-review` and expand **Review your own change**. Paste into **GitHub snapshot JSON**, select **Fill scope from GitHub snapshot** and confirm the revision, protected path and request ID. Add an independently qualified journal or scoped OPA batch if available, then select **Assess local evidence**. Keep private patches in a trusted local build. The snapshot cannot prove execution or authorize a release.

## Feature map

The links below pair implementation paths with representative checks. Each test covers its own boundary. For example, a passing role-control test in React cannot establish server authorization.

### Gateway and policy

| Responsibility | Implementation | Inspect or test |
| --- | --- | --- |
| MCP discovery, initialization and transport | [HTTP headers and principal binding](apps/secure-gateway/src/mcp-http.ts) · [Express, WebSockets and metrics](apps/secure-gateway/src/index.ts) | [Protocol tests](apps/secure-gateway/src/mcp-protocol.test.ts) · [Transport versions](docs/reference/mcp-2026-07-28-migration.md) |
| Seven tools | [Dispatch](apps/secure-gateway/src/mcp-server.ts) handles read, list, search, write, patch, command execution and planning synthesis. Synthesis is a separate operation outside the six-tool Cedar and receipt path. [Tool receipts](apps/secure-gateway/src/tool-call-receipt.ts) can report a denial alongside the response. | [Response shape](apps/secure-gateway/src/tool-call-receipt.test.ts) · [Tool controls](apps/secure-gateway/src/subagent.test.ts) |
| Role sessions, signed principals and startup | [Principal checks](apps/secure-gateway/src/principal-signature.ts) · [Authentication](apps/secure-gateway/src/production-auth.ts) · [Runtime prerequisites](apps/secure-gateway/src/production-profile.ts) | [Principal tests](apps/secure-gateway/src/principal-signature.test.ts) · [Bearer tests](apps/secure-gateway/src/production-auth.test.ts) · [Profile tests](apps/secure-gateway/src/production-profile.test.ts) |
| Policy evaluation | [Rust service](packages/cedar-daemon/src/main.rs) evaluates requests. The [remote client](apps/secure-gateway/src/cedar-remote.ts) requires an explicit allow with zero evaluation errors. A missing service denies by default. | [Reply tests](apps/secure-gateway/src/cedar-remote.test.ts) · [Lean contract](lean/CedarReply.lean) |
| Workspace and outbound boundaries | [File paths](apps/secure-gateway/src/security-sanitize.ts) · [Command checks](apps/secure-gateway/src/command-auditor.ts) · [Outbound middleware](apps/secure-gateway/src/proxy-verifier.ts) only sees routed requests. | [Path tests](apps/secure-gateway/src/security-sanitize.test.ts) · [Command tests](apps/secure-gateway/src/cedar.test.ts) |

### Receipt lifecycle

| Stage | Implementation | Inspect or test |
| --- | --- | --- |
| Sign and verify | [Shared types](packages/core-types/src/index.ts) · [Gateway signer](apps/secure-gateway/src/gateway-signer.ts) · [Crypto providers](packages/crypto-utils/src/index.ts) for local keys, Vault Transit and Google Cloud KMS. AWS signing is unsupported. Development can fall back to local keys. | [Crypto tests](packages/crypto-utils/src/crypto.test.ts) · [Vault options](docker/vault-local/README.md) |
| Admit a verified receipt | [Submission](apps/secure-gateway/src/receipt-submission.ts) compares the signed decision with current policy. Enforce rejects a signed allow when policy now denies. Observation preserves the signed record without granting approval. | [Decision matrix](apps/secure-gateway/src/receipt-submission.test.ts) · [Lean contract](lean/ReceiptSubmission.lean) |
| Preserve local records | [JSON store](packages/database/src/index.ts) · [Seed generation](apps/secure-gateway/src/development-receipts.ts) · [Repair CLI](apps/secure-gateway/src/repair-development-receipts.ts). Read [backup requirements](docs/reference/development-receipt-seeds.md) first. | [Seed tests](packages/database/src/development-receipts.test.ts) · [Production guard](packages/database/src/production-persistence.test.ts) |
| Verify PostgreSQL history | [Prisma](packages/database/prisma/schema.prisma) · [Chain segments](packages/database/src/receipt-segment.ts). Legacy rows leave complete coverage unverifiable even when the new segment passes. | [Migration and concurrent appends](packages/database/test/postgres-receipts.cjs) · [Lean contract](lean/ReceiptCoverage.lean) |

<details>
<summary><strong>Connected console and operational controls</strong> · eight workspaces and companion APIs</summary>

The [React console](apps/admin-dashboard/src/App.tsx) uses [authenticated requests](apps/admin-dashboard/src/lib/api.ts) and polling. Disconnect clears session state while already submitted work may continue. [Session tests](apps/admin-dashboard/src/connected/ConnectedApp.test.tsx) · [API tests](apps/admin-dashboard/src/lib/api.test.ts) · [Operator guide](docs/reference/connected-console.md)

| Workflow | Source | Representative checks |
| --- | --- | --- |
| Inspect requirement, pipeline, security, drift and budget checks. Administrators can opt into read-only quarantine history. | [Agent readiness](apps/admin-dashboard/src/connected/AgentReadiness.tsx) · [Gateway status](apps/secure-gateway/src/index.ts) | [Role, expiry and navigation tests](apps/admin-dashboard/src/connected/ConnectedApp.test.tsx) |
| Search decisions and verify the original JSON separately from chain health | [Decisions](apps/admin-dashboard/src/connected/ConnectedDecisions.tsx) · [Receipt verifier](apps/admin-dashboard/src/connected/ConnectedVerifier.tsx) | [Handoff](apps/admin-dashboard/src/connected/ConnectedDecisions.test.tsx) · [Stale results](apps/admin-dashboard/src/connected/ConnectedVerifier.test.tsx) |
| Compare policy drafts and confirm application as an admin. Chat uses optional Gemini or a rule-based fallback. | [Playground](apps/admin-dashboard/src/tabs/PolicyTab.tsx) · [Prompt checks](apps/secure-gateway/src/ai-firewall.ts) · [Simulator](apps/secure-gateway/src/cedar-evaluator.ts) | [Draft controls](apps/admin-dashboard/src/tabs/ConnectedWorkflows.test.tsx) · [Local policy CLI](scripts/dry-run-policy.js) |
| Record transactions with heuristic masking, filter command history and review role-gated evidence exports | [Transactions API](apps/secure-gateway/src/routes/transactions.ts) · [Ledger](apps/admin-dashboard/src/tabs/LedgerTab.tsx) · [Forensics](apps/admin-dashboard/src/tabs/ForensicsTab.tsx) | [Timeline and export controls](apps/admin-dashboard/src/tabs/ConnectedWorkflows.test.tsx) |
| Monitor readiness and private metrics, review unsigned snapshots and manage the circuit breaker | [Governance](apps/admin-dashboard/src/tabs/ComplianceTab.tsx) · [System settings](apps/secure-gateway/src/routes/system.ts) · [Health](apps/secure-gateway/src/routes/health.ts) | [Role controls](apps/admin-dashboard/src/tabs/GovernanceControls.test.tsx) · [Breaker tests](apps/secure-gateway/src/circuit-breaker-gate.test.ts) |
| Inspect approvals, aggregation, expiry and overrides. Aggregation includes simulated key arithmetic. | [Classification](apps/secure-gateway/src/consensus-auditor.ts) · [Attestations](apps/secure-gateway/src/consensus-attestation.ts) · [Expiry worker](apps/secure-gateway/src/cron-worker.ts) | [Signature checks](apps/secure-gateway/src/consensus-attestation.test.ts) · [Expiry and overrides](apps/secure-gateway/src/cedar.test.ts) |
| Track CI findings, webhook alerts, requirements, test status, feedback alignment, synthesis, subagent budgets and extension requests | [Findings](apps/secure-gateway/src/routes/findings.ts) · [Requirements](apps/secure-gateway/src/routes/plm.ts) · [Compliance trackers](apps/secure-gateway/src/compliance-trackers.ts) · [Model recommendations](apps/secure-gateway/src/model-router.ts) | [Tracker transitions](apps/secure-gateway/src/cedar.test.ts) · [Budget isolation](apps/secure-gateway/src/subagent.test.ts) |
| Review quarantine, command dossiers and interviews | [Interview engine](apps/secure-gateway/src/interview-engine.ts) · [Admin API](apps/secure-gateway/src/index.ts) | [Quarantine tests](apps/secure-gateway/src/bypass-validation.test.ts) |
| Inspect playbooks, throttling, proposed corrections, drift, patches and restore operations | [Sandbox](apps/admin-dashboard/src/tabs/SandboxTab.tsx) · [Isolation script](scripts/sandbox-execute.sh) · [WASI runner](apps/secure-gateway/src/wasi-runner.ts) · [Simulated syscalls](apps/secure-gateway/src/ebpf-monitor.ts) | [Controls](apps/admin-dashboard/src/tabs/GovernanceControls.test.tsx) · [Drift tests](apps/secure-gateway/src/cedar.test.ts) |

</details>

<details>
<summary><strong>Browser review, evidence import and automation</strong> · independent of the connected console</summary>

| Workflow | Source | Representative checks |
| --- | --- | --- |
| Replay dispatch, compare signature copies, inspect snapshots and vary pilot assumptions | [Case](apps/admin-dashboard/src/demo/release-review/BusinessCase.tsx) · [Evidence desk](apps/admin-dashboard/src/demo/EvidenceDesk.tsx) · [Trace](apps/admin-dashboard/src/demo/CaseEvidence.tsx) · [Worksheet](apps/admin-dashboard/src/demo/ReviewCase.tsx) | [Case tests](apps/admin-dashboard/src/demo/release-review/BusinessCase.test.tsx) · [Signature tests](apps/admin-dashboard/src/demo/index.test.ts) · [Handoff proof](lean/Handoff.lean) |
| Explore feature boundaries and vary the Cedar reply, receipt admission and chain coverage inputs locally | [Explorer](apps/admin-dashboard/src/demo/release-review/ProjectExplorer.tsx) · [Feature map](apps/admin-dashboard/src/demo/release-review/capabilities.ts) | [Explorer tests](apps/admin-dashboard/src/demo/release-review/ProjectExplorer.test.tsx) |
| Match an exact PR revision to a qualified journal or OPA batch. Separate approval, execution, file change and attribution. | [Local review](apps/admin-dashboard/src/demo/release-review/ReleaseReview.tsx) · [Engineering exercise](apps/admin-dashboard/src/demo/release-review/EngineeringCase.tsx) · [GitHub snapshot CLI](scripts/export-release-review.py) | [Review tests](apps/admin-dashboard/src/demo/release-review/review.test.ts) · [Exporter tests](scripts/test-release-review-export.py) · [Review proof](lean/ReleaseReview.lean) |
| Scan selected workflow expressions and check receipt signatures for up to five visible commits. Build the local action first. | [Action](packages/github-action/src/index.ts) · [Runner setup and limits](packages/github-action/README.md) · [Standalone scanner](scripts/workflow-scanner.js) | [Action tests](packages/github-action/src/index.test.ts) · [Separate optional Gemini review](.github/workflows/ci-agent-pipeline.yml) |

Imported records require independent source qualification. No finding authorizes release. A signed receipt alone cannot tie a commit to execution.

</details>

<details>
<summary><strong>Storage, signing and repository automation</strong> · choosing a test environment</summary>

- **JSON and repair.** A fresh local store creates three signed examples without executing tools. An existing empty store stays empty. Stop writers and preserve a restricted backup before using `npm run seed:receipts:repair`. It accepts only the recognized old placeholder set with an existing signer. Follow [recovery instructions](docs/reference/development-receipt-seeds.md) for an unknown key or non-seed history.
- **PostgreSQL.** A configured `DATABASE_URL` selects PostgreSQL. To check migration, concurrent appends and legacy evidence, build the database workspace and point `FIDUSGATE_TEST_POSTGRES_URL` at a disposable instance with schema creation privileges. Run `npm run test:postgres --workspace packages/database`. The [fixture](packages/database/test/postgres-receipts.cjs) checks that legacy rows cannot silently become verified.
- **Signing.** Leave provider settings unset for local examples. Vault Transit needs `VAULT_ADDR`, `VAULT_TOKEN` and `KMS_KEY_ID` together. Verify the intended key independently because development transport failures can use local keys. Configuring Vault or Google Cloud KMS does not enable production authentication.
- **GitHub Action.** Build with `npm run build --workspace packages/github-action` after core types and crypto utilities. On a trusted runner with Git, Node 24 action support and the built dependencies, use `./packages/github-action` with the independently trusted public key input `fidusgate_root_key`. Supply receipt markers in the commit messages or pre-provision `.memory/receipts/<full-hash>.json`. The action checks up to five visible commits. Missing history or unverifiable receipts fail. See the [runner example](packages/github-action/README.md) for checkout and key encoding.

</details>

## Verification and delivery

Run these scoped checks from the repository root after the build above. Install Elan for Lean and Python 3 for the exporter tests.

```sh
npm run lint
npm test --workspace packages/github-action
python3 scripts/test-release-review-export.py
./scripts/check-lean.sh
```

The [Lean check](scripts/check-lean.sh) compares five generated TypeScript rules against their proofs. Proofs concern the supplied facts. They cannot authenticate external inputs.

**Use disposable data.** [Full verification](scripts/harness/verify.sh) runs with `./scripts/harness/verify.sh` and requires Docker. Gateway and database tests can reset local data. [CI](.github/workflows/ci.yml) separately runs the PostgreSQL fixture, Cedar validation, [integration smoke](scripts/integration-smoke.sh) and [threat-model checks](docs/adr/0000-threat-model.md).

[Pages](.github/workflows/pages.yml) deploys the static build. [Container publishing](.github/workflows/docker-publish.yml) builds the gateway and connected console. [Release automation](.github/workflows/release.yml) packages the compiled workspaces, synthetic templates, policy, schema, configuration and scripts into `fidusgate-release-dist.tar.gz` and `fidusgate-release-dist.zip` using [semantic-release settings](package.json).

[Documentation](docs/README.md) · [Architecture](docs/reference/architecture.md) · [Contributing](.github/CONTRIBUTING.md) · [Support](.github/SUPPORT.md) · [Security](.github/SECURITY.md) · [Code of conduct](.github/CODE_OF_CONDUCT.md) · [Changelog](CHANGELOG.md) · [Apache 2.0](LICENSE)
