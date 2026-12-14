import { useState } from 'react';
import { DEMO_DECISIONS } from '../index';
import { engineeringRequest } from './engineering';
import { maya } from './maya';
import { exportHandoff, type ReviewInput } from './review';
import { ReviewSources } from './SourceTrace';

const demoReceipt = DEMO_DECISIONS.find((record) => record.id === maya.scope.request);
const options = {
  receipt: 'Receipt alone',
  other: 'Different request',
  exact: 'Matching journal',
} as const;
export type Option = keyof typeof options;

export function sample(option: Option): ReviewInput {
  if (option === 'exact') return maya;
  if (option === 'receipt' || !maya.journal) {
    return { ...maya, journal: undefined, journalReviewed: false };
  }
  return {
    ...maya,
    journal: {
      ...maya.journal,
      records: maya.journal.records.map((record) => ({
        ...record,
        scope: { ...record.scope, request: 'ALT-42' },
      })),
    },
  };
}

export function EngineeringFollowup({
  request,
}: {
  request: ReturnType<typeof engineeringRequest>;
}) {
  const [claim, setClaim] = useState('');
  const task = request.outstanding.find((row) => row.claim === claim);
  return (
    <section aria-label="Engineering follow-up">
      <h3>{request.outstanding.length} open questions</h3>
      <p>
        {request.mode === 'synthetic' ? 'Fictional example' : 'Local review'} ·{' '}
        {request.journalRowsOutsideScope} journal rows excluded · {request.requestedScope.request}
      </p>
      {request.followUp && <p>{request.followUp}</p>}
      {request.outstanding.length > 0 && (
        <label>
          Choose a follow-up
          <select value={task?.claim ?? ''} onChange={(e) => setClaim(e.currentTarget.value)}>
            <option value="">Select an open question</option>
            {request.outstanding.map((item) => (
              <option key={item.claim} value={item.claim}>
                {item.claim}
              </option>
            ))}
          </select>
        </label>
      )}
      <p role="status">
        {task ? task.action : 'Select an unresolved question to find the responsible team.'}
      </p>
    </section>
  );
}

export function EngineeringCase() {
  const [option, setOption] = useState<Option>('receipt');
  const handoff = exportHandoff(sample(option), true);
  const request = engineeringRequest(handoff);
  const { scope, sourceChecks } = handoff;
  const denial = handoff.claims.some((c) => c.id === 'allow' && c.status === 'contradicted');
  return (
    <article className="study-body release-review engineering-case">
      <header data-case-opening="fidus">
        <p className="study-kicker">Platform engineering · Fictional case</p>
        <h1>Which request does the receipt belong to?</h1>
        <p>
          Maya needs to release a scheduling fix to prevent duplicate crew visits. A permissions
          file changed. As the platform engineer, decide which records you still need before
          answering her.
        </p>
      </header>
      <div className="engineering-scope">
        <span>
          {scope.repo} #{scope.pr}
        </span>
        <code>{scope.path}</code>
        <strong>{scope.request}</strong>
      </div>
      <fieldset className="engineering-sources">
        <legend>Keep the file change and vary the decision evidence</legend>
        {(Object.keys(options) as Option[]).map((key) => (
          <label key={key}>
            <input
              type="radio"
              name="engineering-source"
              checked={key === option}
              onChange={() => setOption(key)}
            />
            {options[key]}
          </label>
        ))}
      </fieldset>
      <div className="engineering-outcome" aria-live="polite">
        <h2>{denial ? 'A denial matches this request' : 'The decision is still unresolved'}</h2>
        <p>
          {denial
            ? 'Two independently checked journal rows identify FG-1048 and the exact revision. The journal supplies the denial. The receipt still lacks a link to this revision.'
            : sourceChecks.journalIgnored
              ? 'Both journal rows belong to ALT-42. Even with the same path and candidate, neither can answer Maya’s question about FG-1048.'
              : 'The receipt says deny. It contains no request ID or candidate commit. Ask the policy owner for an original decision record with both identifiers.'}
        </p>
      </div>
      <p>
        In all three cases the file changed. Only an independent observation could show whether the
        tool ran and whether that run caused this change.
      </p>
      <EngineeringFollowup key={option} request={request} />
      {demoReceipt && (
        <details>
          <summary>Inspect the receipt fields</summary>
          <p>
            The example receipt records a tool and decision. Its signature covers the payload. The
            request number comes from the surrounding case.
          </p>
          <p>
            {demoReceipt.receipt.payload.tool_name} ·{' '}
            {String(demoReceipt.receipt.payload.args?.path)} ·{' '}
            {demoReceipt.receipt.payload.decision}
          </p>
          <p>
            Signature algorithm · {demoReceipt.receipt.signature.alg} · Key{' '}
            {demoReceipt.receipt.signature.kid}
          </p>
        </details>
      )}
      <div className="review-actions">
        <a href="#/release-review">Review your own records</a>
        <a href="#/technical?packet=original&fixture=FG-1048&stage=signature">
          Inspect the original demo receipt
        </a>
      </div>
      <ReviewSources />
    </article>
  );
}
