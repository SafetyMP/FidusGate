# FidusGate documentation

[Project overview](../README.md) · [Run the gateway and console](guides/getting-started.md) · [Review local evidence](guides/protected-change-review.md)

## Browse by topic

| Folder | Guides and reference |
| --- | --- |
| [Setup and workflows](guides/) | [Development setup](guides/getting-started.md) · [Protected changes](guides/protected-change-review.md) · [Browser simulation and publishing](guides/github-pages-demo.md) |
| [Runtime reference](reference/) | [Architecture](reference/architecture.md) · [Connected console](reference/connected-console.md) · [Receipt seeds](reference/development-receipt-seeds.md) · [PostgreSQL receipt chain](reference/postgres-receipt-chain.md) · [MCP transport](reference/mcp-2026-07-28-migration.md) |
| [Security and design](adr/) | [Threat model](adr/0000-threat-model.md) · [Deny cases](adr/threat-model.yaml) · [Design decisions](#security-and-design-records) · [Verification rules](#receipt-and-authorization-checks) |
| [Product](product/) | [Scope](product/scope.md) · [Alternatives](product/scope.md#where-this-fits) · [Roadmap](product/roadmap.md) · [Dispatch business case](guides/github-pages-demo.md#github-pages-demo) |
| [Maintenance](community/README.md) | [Contributing](../.github/CONTRIBUTING.md) · [Local CI](community/local-ci-emulation.md) · [Verification checklist](harness/false-green-checklist.md) · [Visual assets](assets/README.md) |
| [History](history/README.md) | Earlier plans and walkthroughs. Use the setup guides above for current behavior. |

## Code paths

- **Release review** · [Case fixture](../apps/admin-dashboard/src/demo/release-review/maya.ts) · [Snapshot exporter](../scripts/export-release-review.py) · [Review logic](../apps/admin-dashboard/src/demo/release-review/review.ts) · [Examples](../apps/admin-dashboard/src/demo/release-review/review.test.ts)
- **Gateway** · [Console controls](reference/connected-console.md) · [Gateway](../apps/secure-gateway/) · [Cedar daemon](../packages/cedar-daemon/) · [Policy](../policy.cedar)
- **Storage and signing** · [Development receipt seeds](reference/development-receipt-seeds.md) · [PostgreSQL chain](reference/postgres-receipt-chain.md) · [Database](../packages/database/) · [Crypto utilities](../packages/crypto-utils/)

## Receipt and authorization checks

The [release rules](../lean/ReleaseReview.lean) also determine when a recorded denial and observed execution warrant a [separate investigation](guides/protected-change-review.md#when-a-denial-and-execution-disagree). The proof assumes the qualified facts supplied to those rules. It cannot establish the reliability of an imported record.

The evidence desk uses [a Lean-defined set of prerequisites](../lean/Handoff.lean) for the ticket mismatch, archived denial and conflicting-copy findings. The comparison requires a checked signature mismatch on the attached copy, a claimed allow, a verified denial for the archived policy write, and equal checked signature bytes. A malformed envelope or a different signature therefore cannot support the same-signature finding. The browser still performs Ed25519 verification with Web Crypto. The proof covers the inference from those observations to the handoff. Key ownership, file history and execution require independent evidence.

The connected HTTP and MCP gateway paths use the [Lean-defined Cedar reply requirements](../lean/CedarReply.lean). A successful daemon response grants a request only when it explicitly allows it and contains an empty evaluation-error array. An unreadable or incomplete successful reply denies the request, including in development fallback mode. The proof covers the gateway's inference from the decoded facts. The Rust daemon evaluates the Cedar policy.

With Elan installed, run `./scripts/check-lean.sh` to check the proofs and compare the generated TypeScript rules byte-for-byte. Run `npm test --workspace apps/admin-dashboard` for the Web Crypto and handoff tests. Browsers consume the committed rules without installing Lean.

## Contribute and operate

- [Contributing](../.github/CONTRIBUTING.md): setup, scoped checks, and pull requests.
- [AGENTS.md](../AGENTS.md): agent commands, source navigation, and fail-closed invariants.
- [llms.txt](llms.txt): compact linked index for machine-assisted discovery.
- [Security policy](../.github/SECURITY.md): private vulnerability reporting.
- [Support](../.github/SUPPORT.md) and [code of conduct](../.github/CODE_OF_CONDUCT.md).
- [GitHub presentation](community/github-presentation.md): repository metadata, preview assets, and discovery maintenance.
- [Branch protection](community/github-branch-protection.md): maintainer guidance for required checks.
- [Visual assets](assets/README.md): current and historical screenshots.
- [Local CI emulation](community/local-ci-emulation.md): Docker/`act` tooling and its requirements.
- [False-green checklist](harness/false-green-checklist.md): distinguish executed checks from unsupported success claims.

## Security and design records

These records explain boundaries and decisions. Read them alongside current code; a planned integration is not evidence that production behavior is implemented.

| Record | Subject |
| --- | --- |
| [Threat model](adr/0000-threat-model.md) | Objectives and exclusions |
| [OWASP MCP mapping](adr/0001-owasp-mcp-top-10.md) | Reference control mapping |
| [Production authentication](adr/0002-production-auth-mcp.md) | Missing OIDC/BFF/JWKS implementation and fail-closed startup |
| [KMS and PostgreSQL](adr/0003-production-kms-postgres.md) | Provider and persistence boundaries |
| [Sandbox and supply chain](adr/0004-production-sandbox-supply-chain.md) | Runtime requirements and isolation boundaries |
| [Console information architecture](adr/0005-admin-console-ia.md) | Earlier console structure; see the connected redesign for current workspaces |
| [Data and AI honesty](adr/0006-data-ai-honesty.md) | Distinguishing real operations and simulated surfaces |
| [MCP transport migration](reference/mcp-2026-07-28-migration.md) | Implemented protocol-version handling and transport notes |

## Repository skills and historical material

The focused [cedar-mcp-receipts skill](../.github/skills/cedar-mcp-receipts/SKILL.md) describes Cedar tool gates and receipt verification. Its adapted source is attributed in the skill. The [code-review skill](../.github/skills/code-review/SKILL.md) and [path-specific instructions](../.github/instructions/) support repository work. Additional [skills](../skills/) are reference playbooks, not evidence of enabled integrations or authority to execute actions.

The [historical archive](history/README.md) groups the original plans, task lists and walkthroughs by phase. The [factory overlay](community/factory-overlay.md) records internal workflow history. Use the current guides above for setup and behavior.
