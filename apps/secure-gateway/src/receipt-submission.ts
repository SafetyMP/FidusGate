import type { AuditReceipt } from '@fidusgate/core-types';
import { receiptSubmission } from './receipt-submission.generated';

/** A fresh policy assessment is separate from the decision covered by the issuer signature. */
export async function storeVerifiedReceipt(
  receipt: AuditReceipt,
  policy: AuditReceipt['payload']['decision'],
  enforce: boolean,
  append: (receipt: AuditReceipt) => Promise<string>,
) {
  const outcome = receiptSubmission[enforce ? 'enforce' : 'observe'][receipt.payload.decision][policy];
  if (outcome !== 'reject') await append(receipt);
  return outcome;
}
