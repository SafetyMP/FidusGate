# FidusGate

**Can you let an AI assistant fix double bookings without letting it change the limits on its own work?**

Dispatchers catch duplicate visits by phone. By the time they reach both crews, a second customer may have to wait. The software team wants to prevent repeat bookings, but it combined the fix with changes to the AI assistant’s permissions. Maya, the operations director, usually relies on the team’s word. FidusGate lets her check their claim against the decision for this exact request, the proposed changes and the approvals. A scheduling fix might reduce calls. Maya needs to know if she can consider it separately.

[SafetyMP · How a disputed permission changed the design of FidusGate](https://github.com/SafetyMP/SafetyMP/blob/main/docs/lessons/fidus.md)

[**Try the decision**](https://safetymp.github.io/FidusGate/#/case) · [Review local records](docs/guides/protected-change-review.md) · [Run the gateway](docs/guides/getting-started.md) · [Documentation](docs/README.md)

[![Fictional dispatch map with two crews booked for one job and a release decision](docs/assets/fg1048-case.png)](https://safetymp.github.io/FidusGate/#/case)

## Try the business case

Trust the team, hold both changes or ask for separate decisions. Help Maya check which decision belongs to this update. Try an unrelated request before matching the right one. Open **Technical · Inspect signatures** to compare the forwarded copy with the original, then return to the same decision.

Suppose a second proposal arrives at 08:00. Change the morning proposal from a separately approved fix to one that still alters the assistant’s rules. What does a blanket hold delay now? Add a record showing that an action ran after a refusal. Assign an investigator and see who owns the discrepancy in the briefing.

Change the number of duplicate bookings, the approval and the account of what happened. **Brief the next dispatcher** carries the revised workload and open questions into the next shift. Choose who visits Pier Road, try a customer’s response to the delay, then decide whether to ask for the scheduling fix separately.

**What to measure.** Dispatch can compare late visits and call time before and after a scheduling fix. Evaluate FidusGate separately. Give reviewers the same disputes with their normal records and with FidusGate. Time how long it takes to reach the right investigator and count missed conflicts. Keep the simpler process if it works as well.

The scenario is fictional. The workload estimate uses illustrative assumptions. No tools run, no policy is evaluated and no release is authorized.

## Use it with your team

| If you need to… | Start here |
| --- | --- |
| Review a change without deploying a gateway | [Import a GitHub snapshot and a decision journal or scoped OPA batch](docs/guides/protected-change-review.md). Qualify sources yourself, then review findings in place. |
| Ask engineering for missing records | [Compare a receipt with two journals](https://safetymp.github.io/FidusGate/#/release-review?view=engineering). A receipt alone cannot establish which revision changed. |
| Inspect signed decisions | [Check the ticket and archive signatures](https://safetymp.github.io/FidusGate/#/technical?packet=received&fixture=FG-1048&stage=signature) or [run the connected console](docs/guides/getting-started.md). |
| Evaluate the implementation | [Architecture and trust boundaries](docs/reference/architecture.md) · [Lean rules](lean/ReleaseReview.lean) · [Review tests](apps/admin-dashboard/src/demo/release-review/review.test.ts) |

## Run the browser demo

Use Node.js 22 and npm 10.9.2 in a fresh checkout.

```sh
npx --yes npm@10.9.2 ci
npm run build --workspace packages/core-types
npm test --workspace apps/admin-dashboard
VITE_FIDUSGATE_DEMO=true npm run build --workspace apps/admin-dashboard -- --base=/FidusGate/
npm run preview --workspace apps/admin-dashboard -- --host 127.0.0.1 --base=/FidusGate/
```

Open the printed URL under `/FidusGate/`. [Preview and publishing guide](docs/guides/github-pages-demo.md)

The separate MCP gateway is a reference implementation with Cedar authorization and Ed25519 decision receipts. Signatures check integrity against a key. They cannot establish key ownership, execution or complete history. Production startup refuses to run while production authentication is incomplete. Use disposable data for gateway tests and the full Docker harness.

[Contributing](.github/CONTRIBUTING.md) · [Support](.github/SUPPORT.md) · [Security](SECURITY.md) · [Code of conduct](.github/CODE_OF_CONDUCT.md) · [Changelog](CHANGELOG.md) · [Apache 2.0](LICENSE)
