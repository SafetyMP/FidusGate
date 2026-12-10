# FidusGate

Harbor Dispatch has a fix for duplicate appointments, but the release is on hold. A coding assistant requested an edit to its own permissions file. Maya, the release lead, has an engineer’s copy of the decision. While the team checks what happened, dispatchers have to call crews to confirm which visits to make.

FidusGate is a reference **Model Context Protocol (MCP) policy gateway and operator console**. Cedar evaluates the assistant’s tool request, and the gateway can sign a receipt recording its decision and the policy used. That gives Maya a way to check the copy attached to her ticket. The repository owner can supply the file history if she also needs to establish whether the file changed.

[**Investigate Maya’s release ticket**](https://safetymp.github.io/FidusGate/#/case) · [Run locally](docs/getting-started.md) · [Documentation](docs/README.md) · [Project direction](docs/DESIGN-PIVOT.md)

[![CI](https://github.com/SafetyMP/FidusGate/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/SafetyMP/FidusGate/actions/workflows/ci.yml)
[![CodeQL](https://github.com/SafetyMP/FidusGate/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/SafetyMP/FidusGate/actions/workflows/codeql.yml)
[![Pages demo](https://github.com/SafetyMP/FidusGate/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/SafetyMP/FidusGate/actions/workflows/pages.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)

![FG-1048 business case showing Harbor Dispatch’s delayed release and its permission review](docs/assets/fg1048-case.png)

## Protected-change review pilot

[Open Release review](https://safetymp.github.io/FidusGate/#/release-review) to inspect the fictional FG-1048 change, or [prepare local GitHub and OPA evidence](docs/protected-change-review.md). The review is read-only and does not need the FidusGate gateway. It reports what the supplied, operator-qualified records support for the exact candidate revision; it does not authorize releases or verify the provenance of imported files.

## Why FidusGate

In the synthetic case, decide what Maya can tell the release team from the forwarded ticket. Then compare the archived receipt and the file history. The browser checks the receipt signature against the public demo key. Maya still has to decide what belongs in the change ticket and who should investigate any remaining gap. [Open the business case](https://safetymp.github.io/FidusGate/#/case) · [Inspect the signature evidence](https://safetymp.github.io/FidusGate/#/technical?packet=received&fixture=FG-1048&stage=signature)

A platform security lead can test whether signed receipts improve an investigation. Give reviewers the same disputed changes with ordinary decision logs and with signed receipts. Compare time to a defensible handoff, count conclusions the evidence cannot support, and include the effort to maintain trusted signing keys.

### Follow Maya’s evidence through the code

1. **What did the assistant ask to do?** The case opens a saved tool request and its recorded policy decision. In a connected deployment, the MCP server evaluates a tool call against the active Cedar policy before it can proceed. [Case fixtures](apps/admin-dashboard/src/demo/fixtures.ts) · [MCP request handler](apps/secure-gateway/src/mcp-server.ts) · [Cedar policy](policy.cedar)
2. **Is the forwarded decision intact?** The gateway constructs a receipt payload containing the decision and policy digest. In the demo, the browser verifies the serialized payload with Ed25519 and the public demo key. In the technical guide, run the signature check on the forwarded copy and the archive, then inspect the two submitted envelopes. [Receipt payload](apps/secure-gateway/src/tool-call-receipt.ts) · [Browser verifier](apps/admin-dashboard/src/demo/index.ts) · [Verification tests](apps/admin-dashboard/src/demo/index.test.ts)
3. **What happened to the file?** The guide lets Maya inspect two recorded revisions alongside the receipt. The fixture supplies the file history independently. The release team still needs a trusted source for the key and evidence connecting any file change to an actor. [File-history records](apps/admin-dashboard/src/demo/caseRecords.ts) · [Technical guide implementation](apps/admin-dashboard/src/demo/CaseEvidence.tsx)

### How the handoff decides which receipt claims to include

The evidence desk uses [a Lean-defined set of prerequisites](lean/Handoff.lean) for the ticket mismatch, archived denial and conflicting-copy findings. The comparison requires a checked signature mismatch on the attached copy, a claimed allow, a verified denial for the archived policy write, and equal checked signature bytes. A malformed envelope or a different signature therefore cannot support the same-signature finding. The browser still performs Ed25519 verification with Web Crypto. The proof covers the inference from those observations to the handoff. Key ownership, file history and execution require independent evidence.

The connected HTTP and MCP gateway paths use the [Lean-defined Cedar reply requirements](lean/CedarReply.lean). A successful daemon response grants a request only when it explicitly allows it and contains an empty evaluation-error array. An unreadable or incomplete successful reply denies the request, including in development fallback mode. The proof covers the gateway's inference from the decoded facts. The Rust daemon evaluates the Cedar policy.

With Elan installed, run `./scripts/check-lean.sh` to check the proofs and compare the generated TypeScript rules byte-for-byte. Run `npm test --workspace apps/admin-dashboard` for the Web Crypto and handoff tests. Browsers consume the committed rules without installing Lean.

## Choose your experience

| | Public demo | Gateway-connected console |
| --- | --- | --- |
| Start | [Open GitHub Pages](https://safetymp.github.io/FidusGate/) | [Local setup](docs/getting-started.md) |
| Data | Two synthetic signed gateway records, a disputed copy and an illustrative file-history export | Records from your configured gateway; fresh local stores include labeled development examples |
| Policy review | Compare a ticket claim with the archived decision and repository chronology | Active/draft simulation through the gateway; enforcement uses the separately running Cedar daemon |
| Receipt verification | Real Ed25519 checks against a public demo key, entirely in the browser | Original receipt JSON submitted to the configured gateway verifier |
| Operations | No login, backend, agent connection, or tool execution | Development role-scoped sessions; Decisions, Policy playground, Receipt verifier, Transactions, Governance, Forensics, and Sandbox |

The technical evidence view exports the selected envelopes, check results and optional file-history snapshots in the browser. The connected console can perform real operations through its gateway; role checks, confirmations, and server-side controls remain in place.

## Scope and trust

**This is a reference implementation, not a production-hardened security product.**

| Implemented | Boundary |
| --- | --- |
| Cedar authorization for supported MCP tool calls sent to this gateway | It does not intercept tools run elsewhere. The daemon must run separately; unavailable authorization denies by default. |
| Ed25519 signatures and linked receipt hashes | A valid signature establishes integrity under a key. A valid chain checks continuity of the supplied records. Neither alone proves tool execution, completeness of history, or trustworthy issuer identity. |
| Development bootstrap authentication and role checks | Production OIDC/BFF/JWKS authentication is not implemented; production startup deliberately fails closed. |
| Local JSON persistence, [PostgreSQL receipt chain](docs/postgres-receipt-chain.md) and KMS integration code | Local seeds and keys are development material. Integration code is not evidence of a qualified production deployment. |
| Sandbox, governance, and forensic workflows | Some telemetry and identity fields are illustrative; syscall monitoring models command strings, not live kernel probes. |

The MCP tool path emits decision receipts when a signing key is available. `submit_ibp_synthesis` is a separate workflow that does not use the Cedar tool gate or issue that receipt. Fresh development receipts explicitly state that no tool was executed. See [architecture and trust boundaries](docs/ARCHITECTURE.md), [development receipt seeds](docs/development-receipt-seeds.md), and the [threat model](docs/adr/0000-threat-model.md).

## Run and contribute

Use **Node.js 22** and **npm 10.9.2**, matching CI. The [getting-started guide](docs/getting-started.md) covers locked installation, separate console/gateway startup, development sign-in, optional Cedar startup, and common setup failures. Browsing the console and verifying seeded receipts do not require Docker; sandbox execution and the full verification harness do.

The stack is TypeScript, React/Vite, Node.js/Express, Rust Cedar, and npm workspaces with Turborepo. Runtime enforcement and cryptographic verification live in separate packages from the UI.

| Resource | Purpose |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | Runtime paths, source map, and security boundaries |
| [Roadmap](docs/ROADMAP.md) | Current experience, next priorities, and deferred work |
| [Contributing](CONTRIBUTING.md) | Development and pull request expectations |
| [AGENTS.md](AGENTS.md) · [llms.txt](llms.txt) | Agent entry points, commands, and source navigation |
| [Security policy](SECURITY.md) | Private vulnerability reporting |
| [Support](SUPPORT.md) · [Code of conduct](CODE_OF_CONDUCT.md) | Community help and conduct |
| [Releases](https://github.com/SafetyMP/FidusGate/releases) · [Changelog](CHANGELOG.md) | Published change history |

Licensed under [Apache License 2.0](LICENSE). Adapted skill material retains its attribution in the relevant skill files.
