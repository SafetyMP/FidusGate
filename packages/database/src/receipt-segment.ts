import type { AuditReceipt } from '@fidusgate/core-types';
import { verifyAuditChain } from '@fidusgate/crypto-utils';
import type { AuditReceipt as ReceiptRow } from '@prisma/client';
import { createHash } from 'node:crypto';
import { receiptCoverage } from './receipt-coverage';

export function appendReceipt(receipt: AuditReceipt, previousReceiptHash: string) {
  const hashInput = JSON.stringify({ payload: receipt.payload, signature: receipt.signature, previousReceiptHash });
  const receiptHash = createHash('sha256').update(hashInput).digest('hex');
  return { hashInput, receiptHash, previousReceiptHash };
}

function isLegacy(row: ReceiptRow) {
  return row.chainPosition === null && row.hashInput === null;
}

class ReceiptEvidenceError extends Error {}

export function readReceipt(row: ReceiptRow): AuditReceipt {
  if (isLegacy(row)) {
    // Historical projections are available for display. They cannot reconstruct signed bytes.
    return {
      payload: {
        type: row.type, tool_name: row.tool_name, decision: row.decision,
        policy_digest: row.policy_digest, issued_at: row.issued_at.toISOString(),
        issuer_id: row.issuer_id, reason: row.reason ?? undefined,
        claimed_issuer_tier: row.claimed_issuer_tier ?? undefined,
        actualTokensInput: row.actualTokensInput ?? undefined,
        actualTokensOutput: row.actualTokensOutput ?? undefined,
        actualTokensCached: row.actualTokensCached ?? undefined,
        subagentId: row.subagentId ?? undefined, subagentMaxBudget: row.subagentMaxBudget ?? undefined,
      },
      signature: { alg: row.signature_alg as AuditReceipt['signature']['alg'], kid: row.issuer_id, sig: row.signature_sig },
      previousReceiptHash: row.previousReceiptHash, receiptHash: row.receiptHash,
      chainEvidence: 'unverifiable',
    };
  }
  if (row.hashInput === null || row.chainPosition === null) throw new ReceiptEvidenceError('Incomplete receipt evidence');
  const input = JSON.parse(row.hashInput);
  const payload = input?.payload;
  const signature = input?.signature;
  if (!payload || !signature || typeof signature.kid !== 'string'
      || input.previousReceiptHash !== row.previousReceiptHash
      || payload.type !== row.type || payload.tool_name !== row.tool_name
      || payload.decision !== row.decision || payload.policy_digest !== row.policy_digest
      || payload.issuer_id !== row.issuer_id || typeof payload.issued_at !== 'string'
      || Date.parse(payload.issued_at) !== row.issued_at.getTime()
      || (payload.reason ?? null) !== row.reason || (payload.claimed_issuer_tier ?? null) !== row.claimed_issuer_tier
      || (payload.actualTokensInput ?? null) !== row.actualTokensInput
      || (payload.actualTokensOutput ?? null) !== row.actualTokensOutput
      || (payload.actualTokensCached ?? null) !== row.actualTokensCached
      || (payload.subagentId ?? null) !== row.subagentId || (payload.subagentMaxBudget ?? null) !== row.subagentMaxBudget
      || signature.alg !== row.signature_alg || signature.sig !== row.signature_sig) {
    throw new ReceiptEvidenceError('Malformed or inconsistent receipt hash input');
  }
  return { payload: input.payload, signature: input.signature, previousReceiptHash: row.previousReceiptHash, receiptHash: row.receiptHash };
}

export function coverage(count: number, legacyCount: number, segmentValid: boolean) {
  const status = receiptCoverage[Number(segmentValid)][Number(legacyCount > 0)];
  return { status, valid: status === 'verified', count, legacyCount, segmentCount: count - legacyCount, segmentValid };
}

export function verifyReceiptRows(rows: ReceiptRow[]) {
  const segment = rows.filter(row => !isLegacy(row));
  const legacyCount = rows.length - segment.length;
  try {
    const receipts: AuditReceipt[] = [];
    for (const [index, row] of segment.entries()) {
      if (row.chainPosition !== BigInt(segment.length - index) || row.hashInput === null
          || createHash('sha256').update(row.hashInput).digest('hex') !== row.receiptHash) {
        return coverage(rows.length, legacyCount, false);
      }
      receipts.push(readReceipt(row));
    }
    return coverage(rows.length, legacyCount, verifyAuditChain(receipts));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof ReceiptEvidenceError) {
      return coverage(rows.length, legacyCount, false);
    }
    throw error;
  }
}
