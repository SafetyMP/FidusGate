import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuditReceipt } from '@fidusgate/core-types';
import { generateKeyPair, LocalKMSProvider } from '@fidusgate/crypto-utils';
import { describeReceiptAssessment, storeVerifiedReceipt } from './receipt-submission';

test('receipt ingestion preserves the signed envelope on every admitted policy assessment', async () => {
  const keys = generateKeyPair();
  const signer = new LocalKMSProvider();
  const decisions = ['allow', 'deny'] as const;
  for (const signed of decisions) {
    const receipt = signer.signPayload({
      type: 'protectmcp:decision', tool_name: 'fixture', decision: signed,
      policy_digest: 'fixture-policy', issued_at: '2026-01-01T00:00:00Z', issuer_id: 'fixture',
    }, keys.privateKeyHex, 'fixture');
    const original = JSON.stringify(receipt);
    for (const policy of decisions) {
      for (const enforce of [true, false]) {
        const stored: AuditReceipt[] = [];
        const result = await storeVerifiedReceipt(receipt, policy, enforce, async row => {
          stored.push(structuredClone(row));
          return 'stored';
        });
        const reject = enforce && signed === 'allow' && policy === 'deny';
        assert.equal(stored.length, reject ? 0 : 1);
        assert.equal(result === 'reject', reject);
        assert.equal(result === 'recordAllowed', signed === 'allow' && policy === 'allow');
        for (const row of stored) {
          assert.equal(JSON.stringify(row), original);
          assert.equal(signer.verifyReceipt(row, keys.publicKeyHex), true);
        }
      }
    }
  }
});

test('receipt alerts distinguish signed decisions from current policy assessments', () => {
  assert.equal(describeReceiptAssessment('deny', 'allow'), 'Signed receipt decision: DENY. Current gateway assessment: ALLOW.');
  assert.equal(describeReceiptAssessment('allow', 'deny'), 'Signed receipt decision: ALLOW. Current gateway assessment: DENY.');
});
