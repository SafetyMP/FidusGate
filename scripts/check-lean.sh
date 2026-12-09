#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
lean -DwarningAsError=true --run lean/Handoff.lean | diff -u apps/admin-dashboard/src/demo/handoffRules.ts -
lean -DwarningAsError=true --run lean/CedarReply.lean | diff -u apps/secure-gateway/src/cedar-reply-facts.ts -
lean -DwarningAsError=true --run lean/ReceiptCoverage.lean | diff -u packages/database/src/receipt-coverage.ts -
lean -DwarningAsError=true --run lean/ReceiptSubmission.lean | diff -u apps/secure-gateway/src/receipt-submission.generated.ts -
