# FidusGate

**Can Harbor Dispatch ship its scheduling fix?** Duplicate appointments are sending dispatchers back to the phone to prevent second visits. Maya, the release lead, can end those calls with a fix, but the same update changes the file that sets a coding assistant’s permissions.

Help Maya decide whether to clear the change or ask for more evidence. FidusGate lets a release owner compare the ticket with the original decision, check approval for the exact version and share a note about what remains unresolved.

**[Try Maya’s case](https://safetymp.github.io/FidusGate/#/case)** · [Review local records](docs/protected-change-review.md) · [Run the gateway](docs/getting-started.md) · [Documentation](docs/README.md)

[![CI](https://github.com/SafetyMP/FidusGate/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/SafetyMP/FidusGate/actions/workflows/ci.yml)
[![Pages demo](https://github.com/SafetyMP/FidusGate/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/SafetyMP/FidusGate/actions/workflows/pages.yml)

## Try a release review

In this fictional case, a forwarded ticket says the assistant had permission to edit the file. Platform security has the archived decision. What can Maya tell the team about who made the change?

1. [Read the fictional case](https://safetymp.github.io/FidusGate/#/case), then open the [detailed release review](https://safetymp.github.io/FidusGate/#/release-review) to compare the claims.
2. [Check both signatures](https://safetymp.github.io/FidusGate/#/technical?packet=received&fixture=FG-1048&stage=signature) against the public demo key. Compare the archived denial with the ticket copy.
3. Inspect the file history. The diff shows a change. Attributing it to the assistant requires independent evidence linking execution to that change.

![FG-1048 business case showing Harbor Dispatch’s delayed release and its permission review](docs/assets/fg1048-case.png)

### Take the platform engineer’s role

[Which request does the receipt belong to?](https://safetymp.github.io/FidusGate/#/release-review?view=engineering) Compare the same file change with a receipt alone, a journal for a different request and the matching journal. Download the evidence request for engineering. The [local workflow](docs/protected-change-review.md#ask-engineering-for-the-missing-records) also accepts a gateway receipt as a file reference. A receipt alone cannot identify which pull request it concerns.

## Choose a workflow

| Goal | Start here | What to expect |
| --- | --- | --- |
| Review your own records | [GitHub snapshot and OPA or journal import](docs/protected-change-review.md) | Local, read-only comparison. You qualify the sources and decide whether to release. |
| Explore the browser demo | [Build and preview](docs/github-pages-demo.md) | Synthetic records and browser signature checks. No sign-in, gateway, Cedar evaluation or tool execution. |
| Inspect gateway decisions | [Connected setup](docs/getting-started.md) | Role-scoped development sessions, receipt verification and live gateway operations. Run the Rust Cedar daemon separately for policy decisions. |

## Run the demo locally

Use Node.js 22 and npm 10.9.2. From the repository root in a fresh checkout, run the following commands.

```sh
npx --yes npm@10.9.2 ci
npm run build --workspace packages/core-types
npm test --workspace apps/admin-dashboard
VITE_FIDUSGATE_DEMO=true npm run build --workspace apps/admin-dashboard -- --base=/FidusGate/
npm run preview --workspace apps/admin-dashboard -- --host 127.0.0.1
```

Open the preview URL with `/FidusGate/` appended. The environment variable selects the browser-only build. For gateway tests or full verification, use a disposable checkout and datastore. Those tests can reset local data. Docker is required for the full harness.

## Follow Maya’s evidence through the code

1. **What did the assistant ask to do?** The case opens a saved tool request and its recorded policy decision. In a connected deployment, the MCP server evaluates a tool call against the active Cedar policy before it can proceed. [Case fixtures](apps/admin-dashboard/src/demo/fixtures.ts) · [MCP request handler](apps/secure-gateway/src/mcp-server.ts) · [Cedar policy](policy.cedar)
2. **Is the forwarded decision intact?** The gateway constructs a receipt payload containing the decision and policy digest. In the demo, the browser verifies the serialized payload with Ed25519 and the public demo key. In the technical guide, run the signature check on the forwarded copy and the archive, then inspect the two submitted envelopes. [Receipt payload](apps/secure-gateway/src/tool-call-receipt.ts) · [Browser verifier](apps/admin-dashboard/src/demo/index.ts) · [Verification tests](apps/admin-dashboard/src/demo/index.test.ts)
3. **What happened to the file?** The guide lets Maya inspect two recorded revisions alongside the receipt. The fixture supplies the file history independently. The release team still needs a trusted source for the key and evidence connecting any file change to an actor. [File-history records](apps/admin-dashboard/src/demo/caseRecords.ts) · [Technical guide implementation](apps/admin-dashboard/src/demo/CaseEvidence.tsx)

The [release review](apps/admin-dashboard/src/demo/release-review/review.ts) evaluates imported observations against [Lean-defined rules](lean/ReleaseReview.lean). Contradictory evidence leaves a claim unresolved. With Elan installed, run `./scripts/check-lean.sh` to check the proofs and compare all five generated TypeScript files with their committed versions. [How receipt and authorization checks work](docs/README.md#receipt-and-authorization-checks)

## Scope and trust

**The gateway is a reference implementation for development and testing.**

| Implemented | Boundary |
| --- | --- |
| Cedar authorization for supported MCP tool calls sent to this gateway | Tools run elsewhere are outside its scope. The daemon runs separately. Unavailable authorization denies by default. |
| Ed25519 signatures and linked receipt hashes | A valid signature establishes integrity under a key. A valid chain checks continuity of the supplied records. Neither alone proves tool execution, completeness of history, or trustworthy issuer identity. |
| Development bootstrap authentication and role checks | Production startup deliberately fails closed because OIDC/BFF/JWKS authentication is incomplete. |
| Local JSON persistence, [PostgreSQL receipt chain](docs/postgres-receipt-chain.md) and KMS integration code | Local seeds and keys are development material. Integration code is not evidence of a qualified production deployment. |
| Sandbox, governance, and forensic workflows | Some telemetry and identity fields are illustrative. Syscall monitoring models command strings without live kernel probes. |

The MCP tool path emits decision receipts when a signing key is available. `submit_ibp_synthesis` is a separate workflow that does not use the Cedar tool gate or issue that receipt. Fresh development receipts explicitly state that no tool was executed. See [architecture and trust boundaries](docs/ARCHITECTURE.md), [development receipt seeds](docs/development-receipt-seeds.md), and the [threat model](docs/adr/0000-threat-model.md).

## Contribute and get help

[Contributing](CONTRIBUTING.md) · [Roadmap](docs/ROADMAP.md) · [Private security reports](SECURITY.md) · [Support](SUPPORT.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Releases](https://github.com/SafetyMP/FidusGate/releases) · [Changelog](CHANGELOG.md)

Licensed under [Apache License 2.0](LICENSE). Adapted skill material retains its attribution in the relevant skill files.
