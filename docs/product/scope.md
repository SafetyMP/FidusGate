# Product direction: review the change, not just the receipt

The protected-change pilot helps a release owner answer: **What do the records support about this exact candidate revision, and what does someone still need to verify?** Start with a protected path and a specific PR revision. Treat the request, decision, approval, execution, and repository effect as separate claims. Prepare an on-screen handoff that a second reviewer can check.

**Maya’s business case** is the demo entry point. Maya chooses between relying on a team message, holding both changes and separating the assistant’s authority from its scheduling work. A fictional second proposal shows when a blanket hold delays useful work and when both approaches must wait. A record of execution after a denial raises a separate question of who will investigate. A scheduling fix might reduce calls. The review tool helps the manager judge the changes and assign follow-up. The detailed Release review uses the same evidence and supports local GitHub and decision imports. The technical guide is there for readers who want to inspect the original receipt and verify the copy. Both detailed routes are available directly.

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
| [Public demo](https://safetymp.github.io/FidusGate/) | Start with the fictional release decision, or open a read-only review with synthetic or local imported records. Receipt verification is available in the technical guide; no live enforcement or tool execution. |
| [Connected console](../guides/getting-started.md) | Inspect records from a local gateway and use its protected workflows through a development session. |

The fictional dispatch case and the connected workspaces are separate experiences. Neither establishes production readiness.

## Scope and non-goals

FidusGate is not a generic autonomous-agent governance platform, a universal tool interceptor, a production identity provider, or a compliance certification. The current production authentication guard deliberately refuses startup because the OIDC BFF/JWKS verifier is not implemented. Local key storage, seeded data, and simulated telemetry remain explicitly developmental.

Cedar and Ed25519 are established technologies. The project’s focus is how people understand and verify the resulting records, not a claim of novel authorization or cryptography. Adapted skill material retains its source attribution.

## Where this fits

Choose [ToolHive](https://github.com/stacklok/toolhive) for an MCP gateway with centralized policy and audit logging, [Open Policy Agent](https://github.com/open-policy-agent/opa) to evaluate policies, or [Gitsign](https://github.com/sigstore/gitsign) for Git signing. These projects address adjacent work. FidusGate’s pilot serves the release owner who needs to reconcile a particular GitHub revision, decision record, reviewer and independent execution report without assuming one proves the others. For example, a review can be valid while the record of a denied request running still requires escalation.

## Success criteria

An operations or product stakeholder can explain why the fix is on hold, what the available records establish, and who must answer the remaining question without reading a payload or knowing what MCP is. A reviewer can bring their own scoped records and inspect an evidence-backed handoff without a gateway. The proposed reviewer pilot compares those handoffs with a GitHub checklist; technical tests do not establish that reviewers make better decisions.

These are design and acceptance goals, not measured adoption or usability outcomes. See the [roadmap](roadmap.md), [redesign rationale](../history/console-redesign.md), and [connected-console behavior](../reference/connected-console.md).

## History

The September 2026 positioning pivot established receipts and the console as the focus. The November 2026 redesign applied that direction to both the static demo and gateway-connected experience. The protected-change pilot carries the receipt workflow into a review of one specific repository change. Older phase plans and walkthroughs are historical records, not current setup instructions or delivery commitments.
