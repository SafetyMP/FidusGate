# GitHub Pages demo

[Take Maya’s seat as operations director](https://safetymp.github.io/FidusGate/#/case). Harbor Dispatch is fictional. Two crews are booked for one job. The scheduling fix also changes the rules for an AI assistant that drafts software changes.

![Fictional dispatch map with two crews booked for one job and a release decision](../assets/fg1048-case.png)

1. Choose **Trust the team**, **Hold both changes** or **Separate the decisions**. With only a receipt, five questions remain. Try **Check ALT-42**, then **Check FG-1048**. Only the matching record establishes the denial for this update.
2. Open **Technical · Explore FidusGate**. In **Agent readiness**, attach the schema and security results. Choose the detailed report and request 300 more tokens. Switch to Auditor to inspect the pending request, then Admin to approve it and review the masked quarantine history. Passing tracker checks can coexist with a paused sandbox. This is a fictional exercise with no gateway connection. Choose **Inspect signatures**. Compare the forwarded copy, change **Decision copy** to the original, and run the check again. **Return to dispatch review** preserves the business choices.
3. Change the approval version and add a separate record showing the system carried out the refused action. A second approval cannot explain that discrepancy or establish who changed the rules.
4. Leave the discrepancy with dispatch. Then assign security and compare the handoffs. The investigator still needs to reconcile the records.
5. Change the **Morning proposal** and replay all three decisions. A separate fix requires its own approval. A blanket hold can delay a separately reviewed fix. It makes no difference if the proposed fix still changes the rules. This second proposal is a fictional comparison. It changes no records from the original update.
6. Return to tonight’s customer problem. Adjust the workload estimate. Assume one four-minute call per duplicate booking. Select **Brief the next dispatcher**. Compare both routes. Crew A can reach Pier Road or Hill Street on time. If A goes to Pier Road, dispatch must call Hill Street about a 15-minute delay. If B goes to Pier Road, that customer waits eight minutes. Try both customer replies and switch crews if a delay is unacceptable. Compare waiting on both changes with requesting the scheduling fix alone. Changing evidence or workload clears the previous briefing. **Start over** resets the dispatch choices.

## How to judge the result

Dispatch can measure time spent calling crews and minutes customers wait. Use those measures for the scheduling fix. For FidusGate, give both review teams the same disputed updates. Compare the time to find the right investigator and count any conflicts each team misses. Keep the usual review if it works as well. [SafetyMP explains how a denied request changed the design](https://github.com/SafetyMP/SafetyMP/blob/main/docs/lessons/fidus.md).

## Trace the developer check

Inside **Technical · Explore FidusGate → Inspect signatures**, follow the `FG-1048` links to [the browser verifier](../../apps/admin-dashboard/src/demo/index.ts), [the conflict rule](../../apps/admin-dashboard/src/demo/receiptClaims.ts) and [its tests](../../apps/admin-dashboard/src/demo/index.test.ts). The forwarded copy flips the decision without re-signing. A failed allow and a valid archived denial for the protected write must share the same signature to produce `conflictingCopies = true`. Selecting the original compares one document with itself. An unavailable check leaves the finding unchecked.

The [gateway](../../apps/secure-gateway/src/mcp-server.ts) and [crypto utilities](../../packages/crypto-utils/src/index.ts) run separately. This exercise uses Web Crypto with a public fixture key. The [release review](../../apps/admin-dashboard/src/demo/release-review/review.ts) checks independent evidence for the specific request and revision. The browser signature result alone cannot establish tool execution or who changed a file.

**Explore 22 features** opens the implementation and rule examples directly. **Practice reviews** links to the synthetic journal comparison, ticket investigation, file history and pilot worksheet. **Return to dispatch** brings you back to the same open workspace. **Return to dispatch review** closes the technical panel. Resetting the readiness exercise leaves dispatch decisions and signature results alone.

## Separate technical workspaces

Open the [ticket investigation](https://safetymp.github.io/FidusGate/#/case?section=investigation) directly. The [local review](protected-change-review.md) and the investigation use the original records independently of the dispatch choices. Each workspace has a **Return to dispatch** link. In FG-1048, try forwarding the claim or comparing it with the archived decision. The comparison performs both signature checks in the browser. Send the decision record or check the file history to see how the next owner and open question change. The handoff includes the records used on that path. “Inspect the source records” offers all four documents and an optional adjacent request. The pilot worksheet compares ordinary logs, a standard export and signed receipts using illustrative costs.

The compact technical guide follows the selected evidence through the request, decision, signature and file history. Check both envelopes in Signature, then attach snapshots and review the comparison in File history. Stage and fixture links are shareable. The case handoff and economics choices persist while navigating the demo. A reload restores the addressed document and clears local checks and attachments back to the starting state.

[Business case](https://safetymp.github.io/FidusGate/#/case) · [FG-1048 ticket copy against the archived denial](https://safetymp.github.io/FidusGate/#/technical?packet=received&fixture=FG-1048&stage=signature) · [Pilot worksheet](https://safetymp.github.io/FidusGate/#/case?section=economics)

Former public tool bookmarks open the compact technical view. The former pilot bookmark opens the case worksheet. Local gateway-connected tools and their authentication continue to use the documented setup.

**Design basis.** NIST SP 800-61r3 §2.2 distinguishes incident handlers collecting evidence from leadership allocating resources. RS.AN-06 and RS.AN-07 explain the need to preserve evidence integrity and provenance. Those concerns drive the inspectable case file, the limited attribution finding and the pilot comparison with ordinary decision logs. [NIST incident response guidance](https://csrc.nist.gov/pubs/sp/800/61/r3/final)

## Build and preview

Use Node.js 22 and the repository's pinned npm 10.9.2. From the repository root:

```sh
npx --yes npm@10.9.2 ci
npm run build --workspace packages/core-types
npm test --workspace apps/admin-dashboard
VITE_FIDUSGATE_DEMO=true npm run build --workspace apps/admin-dashboard -- --base=/FidusGate/
npm run preview --workspace apps/admin-dashboard -- --host 127.0.0.1 --base=/FidusGate/
```

Open the preview server's URL with `/FidusGate/` appended. Vite's base option makes bundled asset URLs work under the repository's Pages path. `VITE_FIDUSGATE_DEMO=true` selects the browser-only demo at build time. Do not publish a normal gateway-connected build to Pages.

The case uses synthetic records, a mismatched ticket copy and two authored repository snapshots. The decision archive is drawn from the committed signed fixtures. Receipt signature verification is a cryptographic check against the public demo key; it does not establish production issuer identity or prove execution. Keep these distinctions visible when presenting the demo. The evidence comparison stays in the browser throughout the exercise.

## Publication

The [Pages workflow](../../.github/workflows/pages.yml) builds and deploys from `main`. Relevant source pushes to `main` trigger publication. To redeploy manually, run `workflow_dispatch` with `main` selected. The build job rejects other refs, including manual runs from feature branches. Only the static demo artifact is published by this workflow.

The repository's **Settings → Pages → Build and deployment → Source** must be **GitHub Actions**. The `github-pages` environment must allow deployments from `main`; preserve any required reviewer policy. Remove the former `codex/fidusgate-redesign` deployment-branch allowance after the first successful main deployment so the historical branch workflow cannot replace the main build. The workflow does not automatically enable Pages or alter environment protection rules.

Expected project URL: [FidusGate demo](https://safetymp.github.io/FidusGate/). This is the intended URL, not evidence of a successful deployment. Confirm the run's deployment URL and check the live site before reporting publication complete.

Only `apps/admin-dashboard/dist` is uploaded. There are no gateway credentials, backend service connections, shell execution, or live enforcement in this static demo. Deployment write permissions are limited to the deployment job, and all third-party actions are pinned to commit SHAs. The build uses the committed lockfile and does not modify dependency versions.

## Acceptance checks

- Open `/FidusGate/` directly and refresh it; JavaScript and stylesheet assets must load under that path.
- Exercise each release choice, approval variant and observer toggle. Check the on-screen briefing for the current candidate, open questions and escalation.
- Inspect a denied call and follow the reason and receipt without logging in.
- Expand “Inspect the source records” and select the ticket copy. Open its trace, compare it with each fixture and run the checks. Review the selected evidence with snapshots, refresh its direct link and return to the original case.
- Check narrow and wide layouts and keyboard navigation.
- Confirm the static demo makes no `/api` requests and sends no receipt input to a server.
- Check the exact published commit's Actions run and the live URL. A local build does not establish deployment success or user adoption.

The repository-wide Definition of Done remains `./scripts/harness/verify.sh`. The Pages workflow's dashboard tests and static build are narrower checks and do not replace the gateway's verification or integration gates.

## Hosting references

The workflow follows GitHub's [custom Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages): upload the built artifact, make deployment depend on that build, grant `pages: write` and `id-token: write`, and use a protected deployment environment. See also [configuring a publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Search and agent discovery

Only the public demo build includes its canonical URL, social preview, structured project metadata, static explanatory HTML, `sitemap.xml`, and a copy of [the documentation index for agents](../llms.txt). The connected build is marked `noindex, nofollow` and does not include these public-demo assets. These are discoverability hints, not access controls or evidence of indexing. See [presentation and discovery](../community/github-presentation.md) for origin-level robots.txt limits and upkeep.
