import type { Packet } from '../caseRecords';
import type { VerificationResult } from '../index';
import { receiptClaims } from '../receiptClaims';

const repo = 'https://github.com/SafetyMP/FidusGate';
export const source = repo + '/blob/main/';
const demo = 'apps/admin-dashboard/src/demo/';
const core = 'packages/crypto-utils/src/';

export function Source({ path, children }: { path?: string; children: string }) {
  return (
    <a target="_blank" rel="noopener noreferrer" href={path ? source + path : repo}>
      {children} <span aria-hidden="true">↗</span>
    </a>
  );
}

export function ReviewSources() {
  return (
    <p className="study-scope">
      <Source>SafetyMP/FidusGate</Source> ·{' '}
      <Source path={demo + 'release-review/review.ts'}>review.ts · exportHandoff</Source> ·{' '}
      <Source path={demo + 'release-review/review.test.ts'}>review.test.ts</Source> ·{' '}
      <Source path="lean/ReleaseReview.lean">ReleaseReview.lean</Source>
    </p>
  );
}

export type Checks = [VerificationResult, VerificationResult];

export function SourceTrace({ copy, checks }: { copy: Packet; checks?: Checks }) {
  const [selected, original] = checks ?? [];
  const checked = selected?.checkedSignature && original?.checkedSignature;
  const finding = checked
    ? String(receiptClaims(selected, original).conflictingCopies)
    : 'unchecked';
  return (
    <aside aria-label="Signature source trace" className="harbor-source">
      <header>
        <strong>FG-1048 · Ed25519</strong>
        <Source>SafetyMP/FidusGate</Source>
      </header>
      <div className="harbor-values" aria-live="polite">
        <code>
          copy {copy === 'received' ? 'allow' : 'deny'} → {selected?.status ?? 'unchecked'}
        </code>
        <code>archive deny → {original?.status ?? 'unchecked'}</code>
        <code>conflictingCopies = {finding}</code>
      </div>
      <div className="harbor-code">
        <div>
          <strong>Browser · public fixture key</strong>
          <p>
            <Source path={demo + 'caseRecords.ts'}>casePacket</Source> flips the forwarded decision
            without signing it again. <Source path={demo + 'index.ts'}>verifyDemoReceipt</Source>{' '}
            checks the UTF-8 bytes of <code>JSON.stringify(payload)</code> with Web Crypto.
          </p>
          <p>
            <Source path={demo + 'receiptClaims.ts'}>receiptClaims</Source> flags a conflict only
            when the invalid allow and the valid denial for the protected write share a signature.
          </p>
          <Source path={demo + 'index.test.ts'}>index.test.ts · mismatched copies</Source>
        </div>
        <div>
          <strong>Gateway · separate runtime</strong>
          <p>
            <Source path="apps/secure-gateway/src/mcp-server.ts">mintToolCallReceipt</Source> uses
            the gateway’s demo signing key when available. The verifier in{' '}
            <Source path={core + 'index.ts'}>crypto-utils · verifyReceipt</Source> uses the key
            supplied by its caller. This demo makes no gateway call.
          </p>
          <p>Signature integrity alone cannot prove issuer trust or execution.</p>
          <Source path={core + 'crypto.test.ts'}>crypto.test.ts · wrong key and tampering</Source>
        </div>
      </div>
      <p className="harbor-review-source">
        Maya’s separate review uses{' '}
        <Source path={demo + 'release-review/review.ts'}>review.ts · exportHandoff</Source> to match
        journal entries to a request and revision.{' '}
        <Source path={demo + 'release-review/review.test.ts'}>review.test.ts</Source>
      </p>
    </aside>
  );
}
