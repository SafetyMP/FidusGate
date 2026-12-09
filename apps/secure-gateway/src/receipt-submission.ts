import type { AuditReceipt } from '@fidusgate/core-types';
import { receiptSubmission } from './receipt-submission.generated';

type Decision = AuditReceipt['payload']['decision'];

export function describeReceiptAssessment(signed: Decision, policy: Decision): string {
  return `Signed receipt decision: ${signed.toUpperCase()}. Current gateway assessment: ${policy.toUpperCase()}.`;
}

/** A fresh policy assessment is separate from the decision covered by the issuer signature. */
export async function storeVerifiedReceipt(
  receipt: AuditReceipt,
  policy: Decision,
  enforce: boolean,
  append: (receipt: AuditReceipt) => Promise<string>,
) {
  const outcome = receiptSubmission[enforce ? 'enforce' : 'observe'][receipt.payload.decision][policy];
  if (outcome !== 'reject') await append(receipt);
  return outcome;
}
