# Review a protected change without a gateway

FidusGate’s browser-only **Release review** is a pilot for release owners. It starts from one repository, pull request, base/head pair, protected path and exact request ID. It reports supported, contradicted or insufficient evidence per claim. An allow is not execution. A changed file is not attribution. The author cannot qualify as the independent reviewer. No result authorizes or blocks a release.

## Run the example

Open the separate [technical review](https://safetymp.github.io/FidusGate/#/release-review). Select **Return to dispatch** to go to the business case. This workspace starts with the original records regardless of your choices on the map. Maya's fictional FG-1048 case shows a recorded denial and a changed protected file, but no independent evidence of execution, approval or attribution. The new PR-shaped fixture is synthetic. The original signed demo receipt remains separately inspectable; it does not bind the case's GitHub revision or establish what was executed.

## Use your own records

1. From a checkout, capture a local GitHub snapshot with the authenticated `gh` CLI. For example, this reads a public FidusGate PR and retains only the selected patch and minimal review metadata:

   ```sh
   python3 scripts/export-release-review.py SafetyMP/FidusGate 183 README.md > github-snapshot.json
   ```

   Choose or paste the snapshot and select **Fill scope from GitHub snapshot** to populate the repository, PR and commit SHAs. Confirm those values, then enter the protected path and exact request reference. You can also enter scope manually. The exporter checks the PR scope before and after collecting records and rejects an incomplete changed-file list. It is not an atomic snapshot, a push audit log, or proof of GitHub ruleset enforcement. Refresh before a real review; do not infer non-events or current repository state from absent entries. Treat private snapshots as sensitive (patches can contain secrets). The exporter does not commit or upload the file.
2. Add a decision source if available. Supply either the scoped OPA batch below or a conventional decision journal. Files are parsed locally without credentials or API calls. Use one file or pasted document per evidence source.
3. Audit the source and scope before checking a qualification box. Mark independent execution only when the record comes from an observer outside the agent’s self-report. If checking approval, explicitly identify the reviewer and verify that person’s authority and independence under the applicable release policy. FidusGate checks the record's review state and exact head and rejects author self-approval; it does not infer reviewer authority from a GitHub login or decide approval freshness under branch rules. If two usable decision records disagree, the finding stays unresolved. Replacing a source clears its confirmation (and the decision journal’s dependent execution confirmation). Changing scope requires fresh confirmation of both sources.
4. Copy the handoff note into your release ticket. It explains what the records establish and names a next owner, without making the release decision. Download the JSON to retain the complete scope, rule version, source qualification, and per-claim references. It omits patches and raw logs. To reproduce it, retain the two original inputs and use the same qualifications and rule version. It is not a signed attestation.

## When a denial and execution disagree

Suppose a trusted journal records a denial for one request and an independent observer reports the same request running. FidusGate flags this for platform security even if the candidate received an independent code review. The ticket note and the two JSON exports include a `followUp` message in this case. Check the sources and timeline before naming a cause. A separate, independently established link is still necessary to attribute the edit.

The [Lean rule](../../lean/ReleaseReview.lean) requires a denial with no opposing allow and observed execution with no opposing non-execution. Missing, conflicting, out-of-scope or unqualified inputs cannot establish this pair. A missing flag says nothing about the safety of the release. The [review tests](../../apps/admin-dashboard/src/demo/release-review/review.test.ts) cover the mapping from imported records to these facts.

## Ask engineering for the missing records

[Try the engineering exercise](https://safetymp.github.io/FidusGate/#/release-review?view=engineering). The file change stays fixed throughout. **Receipt alone** leaves five questions open. **Different request** excludes both journal rows. **Matching journal** supplies a request and denial. The three remaining questions concern approval, execution and attribution. The sample request has no file attached. Expand **Inspect the receipt fields** to download the fictional receipt and try it in a separate local review.

For your own review, use a trusted local build on localhost. Open **Review your own change** and enter the scope you want investigated. Under **Gateway receipt JSON file**, optionally select a single UTF-8 JSON envelope of up to 256 KiB, with a `protectmcp:decision` or demo `mcp_tool_call` payload and an EdDSA signature object. Even with no snapshot or journal you can request follow-up. In that case all six claims stay unresolved.

Select **Assess local evidence**, then **Download engineering request**. This separate `fidusgate.evidence-request.v1` file includes the requested scope, unresolved claims and conflicts, number of excluded journal rows, and an optional SHA-256 fingerprint of the original file bytes. Keep it private. No raw receipt, signatures, patches, arguments or journal text are included. The recipient can compare the digest against the exact file they hold. Reformatting JSON changes the fingerprint.

The receipt check recognizes a file shape only. It does not authenticate the issuer, verify signatures, bind the receipt to the requested scope or change the release findings. Ask the custodian for an independently recorded link. Never add missing identifiers to a historical record. If a separate qualified journal exists, review it in the journal field. A matching decision still leaves execution and attribution open unless an independent observer supplies them.

### OPA decision log batch

Provide a JSON array of original OPA decision-log events from **one instance** and the policy path `release_review/allow`. Configure your own integration so `input.release_review` already carries the scope; don't retrofit missing bindings into an existing log. Use the unmodified `decision_id` and `result`. OPA `true`/`false` supports the recorded policy decision only, never execution, approval or an observed effect. Only a verified log producer/record may be qualified by the operator. See [OPA decision logs](https://www.openpolicyagent.org/docs/management-decision-logs/).

```json
[{
  "labels": { "id": "example-opa-instance" },
  "decision_id": "25c2dc3b-7c88-4c03-9ca5-981c839ffa80",
  "path": "release_review/allow",
  "input": { "release_review": {
    "repo": "example/repo", "pr": 42,
    "base": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "head": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "path": "policy.cedar", "request": "REQ-42"
  }},
  "result": false
}]
```

### Conventional decision journal

Some producers already maintain conventional decision and execution logs. Adapt their existing structured evidence to this envelope locally, preserving source references. `kind` and `result` pairs: `request/observed`, `decision/allow|deny`, `execution/executed|not-executed`. `effect` is optional and valid only on `execution/executed`: supply it only if an independent observer attests that the exact scoped request caused the protected-path change in that commit. Don't invent a join from temporal proximity or use a rule label as a policy digest.

```json
{
  "schema": "fidusgate.decision-journal.v1",
  "producer": "Example runner audit",
  "records": [{
    "repo": "example/repo", "pr": 42,
    "base": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "head": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "path": "policy.cedar", "request": "REQ-42", "id": "audit/938",
    "kind": "decision", "result": "deny"
  }]
}
```

Imported JSON is not authenticated by the browser. Qualification is an operator assertion, not signature verification. Old FidusGate decision envelopes are not inputs to this proof: the tool-call helper's `policy_digest` may carry a rule or engine label, not a hash over policy bytes, and the legacy helper's payload does not bind the exact request and revision. Preserve those artifacts; verify their integrity separately and label their limited scope.

[Lean](../../lean/ReleaseReview.lean) supplies the compiled claim table and status mapping; `scripts/check-lean.sh` checks the checked-in output against it. The importer and tests establish which records become those modeled facts. Lean does not prove source trust, completeness, execution or the release decision.
