import { isPayload, isRecord } from '../index';
import type { exportHandoff } from './review';

type Handoff = ReturnType<typeof exportHandoff>;

// This identifier lets the custodian locate an exact file. No receipt data enters review().
export async function receiptFingerprint(file: File | Uint8Array<ArrayBuffer>): Promise<string> {
  if ((ArrayBuffer.isView(file) ? file.byteLength : file.size) > 262_144)
    throw new Error('Use a receipt of 256 KiB or less.');
  const bytes = ArrayBuffer.isView(file)
    ? file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
    : await file.arrayBuffer();
  const envelope: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (
    !isRecord(envelope) ||
    !isPayload(envelope.payload) ||
    !['protectmcp:decision', 'mcp_tool_call'].includes(envelope.payload.type) ||
    !isRecord(envelope.signature) ||
    envelope.signature.alg !== 'EdDSA' ||
    typeof envelope.signature.kid !== 'string' ||
    !envelope.signature.kid.trim() ||
    typeof envelope.signature.sig !== 'string' ||
    !/^[0-9a-f]{128}$/i.test(envelope.signature.sig)
  )
    throw new Error('Choose one gateway tool receipt with a payload and EdDSA signature.');
  if (!globalThis.crypto?.subtle)
    throw new Error('Receipt fingerprints require HTTPS or localhost.');
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function engineeringRequest(handoff: Handoff, receiptSha256?: string) {
  const { mode, scope, claims, sourceChecks } = handoff;
  return {
    schema: 'fidusgate.evidence-request.v1',
    mode,
    requestedScope: scope,
    ...(handoff.followUp ? { followUp: handoff.followUp } : {}),
    receiptFile: receiptSha256
      ? {
          sha256: receiptSha256,
          status: 'Unverified file, no link to the requested scope established.',
          request:
            'Ask the issuer to locate these exact bytes, authenticate the decision and supply a separately recorded link to the requested scope.',
        }
      : null,
    journalRowsOutsideScope: sourceChecks.journalIgnored,
    outstanding: claims
      .filter((c) => c.status === 'insufficient')
      .map((c) => ({
        claim: c.id,
        conflict: c.conflict,
        action: c.next,
      })),
    limit:
      'Follow-up request only. No release decision. Do not add missing identifiers to old records.',
  };
}
