# PostgreSQL receipt chain

## Upgrade

Apply the receipt segment migration before deploying the gateway that writes the new format. For databases managed by the committed Prisma migrations, run `npx prisma migrate deploy --schema packages/database/prisma/schema.prisma`. For installations provisioned directly from the previous Prisma schema, apply [the migration SQL](../../packages/database/prisma/migrations/20261209000000_receipt_chain_segment/migration.sql) once through the existing schema-management process. It supports both the original TEXT decision column and the later enum column. The migration only adds missing columns, a constraint and an index. It never updates a receipt or assigns positions to old rows.

New gateway writers share a PostgreSQL transaction lock and append to an independently numbered segment starting at 1 with an empty previous hash. The segment stores the exact UTF-8 JSON serialization used by the gateway's SHA-256 computation. This preserves key order, signed payload fields, signature key IDs and attestations. An older writer running during rollout can still insert a row without evidence. That row is classified as legacy, regardless of its timestamp. Drain older readers and writers before treating this segment as the active audit trail.

## Reading the result

`GET /api/receipts/verify-chain` retains `valid` and `count` and reports `status`, `segmentCount`, `legacyCount` and `segmentValid`. The verifier checks exact digest input, consistency with the stored projections, contiguous positions, previous hashes and the starting link. A sound segment with zero legacy rows reports `verified`. A sound segment with legacy rows reports `unverifiable` and `valid: false`. Malformed or inconsistent new evidence reports `invalid` even when legacy rows exist. An empty store retains the existing empty-chain convention and returns zero receipts. Database access errors fail the request.

The receipt list returns new entries in append order, newest first. It then lists historical projections for reference, with `chainEvidence: "unverifiable"`. Legacy timestamp sorting is for display only. A legacy signature may require an independently retained original payload and key ID.

Lean proves the decision table used by the runtime to report whole-history status given the observed segment result and presence of legacy rows. SQL concurrency, decoding, SHA-256 and Ed25519 run outside that proof. The chain check does not verify issuer signatures or establish completeness against an independently retained head. Whole-segment replacement and deletion of the newest entries require an external checkpoint to detect.

## Reproduce

Run `./scripts/check-lean.sh`, then `npx turbo run build --filter=@fidusgate/database`. Point `FIDUSGATE_TEST_POSTGRES_URL` at a disposable PostgreSQL database with schema creation privileges and run `npm run test:postgres -w @fidusgate/database`. The test isolates its data in generated schemas. The CI job named `postgres-receipts` runs this suite with PostgreSQL 16.

### Receipt submission and a fresh policy decision

The authenticated receipt submission route verifies the issuer signature before evaluating current policy. A fresh assessment can differ from the signed decision. The gateway stores the original signed envelope on admission and returns its fresh assessment separately in `policyDecision`. Enforce mode rejects a signed allow if current policy denies it. Post-submission allow bookkeeping requires both decisions to allow. Configured Slack and Teams receipt alerts identify the signed decision and current policy assessment separately. This check covers the submitted receipt and the gateway's admission decision. It provides no independent observation of an external tool action. [Lean decision rule](../../lean/ReceiptSubmission.lean) · [Gateway implementation](../../apps/secure-gateway/src/receipt-submission.ts)
