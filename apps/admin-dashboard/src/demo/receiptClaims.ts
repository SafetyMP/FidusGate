import { handoffRules } from './handoffRules';
import type { VerificationResult } from './index';

/** Only pass checks for envelopes attached to this handoff. */
export function receiptClaims(copy?: VerificationResult, original?: VerificationResult) {
  const evidence = {
    copyMismatch: copy?.status === 'invalid' && copy.checkedSignature !== undefined,
    copyAllows: copy?.payload?.decision === 'allow',
    archiveDenies:
      original?.status === 'valid' &&
      original.payload?.decision === 'deny' &&
      original.payload.tool_name === 'write_file' &&
      original.payload.args?.path === 'policy.cedar',
    sameSignature:
      original?.checkedSignature !== undefined && copy?.checkedSignature === original.checkedSignature,
  };
  const supported = (claim: keyof typeof handoffRules) =>
    handoffRules[claim].every((fact) => evidence[fact]);
  return {
    ticketMismatch: supported('ticketMismatch'),
    archivedDenial: supported('archivedDenial'),
    conflictingCopies: supported('conflictingCopies'),
  };
}
