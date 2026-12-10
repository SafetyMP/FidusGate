# Product direction: review the change, not just the receipt

The protected-change pilot helps a release owner answer: **What do the records support about this exact candidate revision, and what does someone still need to verify?** Start with a protected path and a specific PR revision. Treat the request, decision, approval, execution, and repository effect as separate claims. Export a handoff that a second reviewer can check.

**Release review** is the demo entry point. Maya’s clearly labeled synthetic case is ready to inspect; visitors can also import local GitHub and decision records. The business case explains the stakes. The technical guide shows how the receipt is verified and where that proof stops. Neither is required to start the review.

The reference MCP policy gateway and its connected console remain available. They illustrate Cedar authorization and signed decision evidence, but the review does not rely on them. A reviewer must qualify imported sources independently; the read-only demo does not authenticate imports or make a release decision.

## Who it serves

- Release owners investigating a disputed change to a policy or CI file.
- Platform and repository owners supplying independent records that establish approval, observed execution, or a link to the change.
- Developers and operators inspecting signed decisions in the separate gateway-connected console.

## Product principles

**Lead with the change.** Show the candidate revision, protected path, and unresolved questions before implementation details. Preserve original source records for inspection and verification.

**Keep evidence claims separate.** Gateway reachability, an allow result, chain continuity, signature validity, issuer trust, and completed execution are different facts. Do not collapse them into one green badge.

**Make exploration accessible.** The static demo needs no account, backend, or local installation. It uses synthetic records and deterministic scenarios. It must never imply that a demo action executed a tool or evaluated Cedar.

**Preserve operational controls.** The connected console retains existing workflows, role restrictions, explicit confirmations, and gateway enforcement. A friendlier interface is not permission to weaken fail-closed behavior.

**Deepen the operator loop.** Prioritize useful explanations, receipt handling, trustworthy verification, and clear setup over adding unrelated platform features.

## Two delivery modes

| Mode | Promise |
| --- | --- |
| [Public demo](https://safetymp.github.io/FidusGate/) | Open a read-only release review with synthetic or local imported records. Receipt verification is available in the technical guide; no live enforcement or tool execution. |
| [Connected console](getting-started.md) | Inspect records from a local gateway and use its protected workflows through a development session. |

Both modes share the same visual language. They do not share a claim of production readiness.

## Scope and non-goals

FidusGate is not a generic autonomous-agent governance platform, a universal tool interceptor, a production identity provider, or a compliance certification. The current production authentication guard deliberately refuses startup because the OIDC BFF/JWKS verifier is not implemented. Local key storage, seeded data, and simulated telemetry remain explicitly developmental.

Cedar and Ed25519 are established technologies. The project’s focus is how people understand and verify the resulting records, not a claim of novel authorization or cryptography. Adapted skill material retains its source attribution.

## Success criteria

A first-time visitor can see why a recorded denial and a changed file do not establish who made the change. A reviewer can bring their own scoped records and export an evidence-backed handoff without a gateway. The proposed reviewer pilot compares those handoffs with a GitHub checklist; technical tests do not establish that reviewers make better decisions.

These are design and acceptance goals, not measured adoption or usability outcomes. See the [roadmap](ROADMAP.md), [redesign rationale](REDESIGN.md), and [connected-console behavior](CONNECTED-CONSOLE-REDESIGN.md).

## History

The September 2026 positioning pivot established receipts and the console as the focus. The November 2026 redesign applied that direction to both the static demo and gateway-connected experience. The protected-change pilot carries the receipt workflow into a review of one specific repository change. Older phase plans and walkthroughs are historical records, not current setup instructions or delivery commitments.
