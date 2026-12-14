import { useState } from 'react';
import { gateState, readinessSummary } from '../../lib/readiness';
import { Source } from './SourceTrace';
import './readiness-practice.css';

type Role = 'developer' | 'auditor' | 'admin';
type Extension = 'none' | 'pending' | 'approved' | 'rejected';

const source = 'apps/admin-dashboard/src/';
const practice = source + 'demo/release-review/';

// Mirror the gateway's status fields using fictional records. Only the console's
// pure interpretation runs here. No token, session, storage or network adapter.
export function practiceReport(
  schema: boolean,
  audit: boolean,
  cost: number,
  extension: Extension,
  paused: boolean,
) {
  const limit = 1000 + (extension === 'approved' ? 300 : 0);
  const spent = 400 + cost;
  const planning = cost > 0 && spent <= limit;
  const report = {
    ready_to_commit: schema && audit && planning,
    circuit_breaker_active: paused,
    gates: {
      plm: {
        passing: schema,
        active_requirement_id: 'REQ-42',
        associated_tests_written: true,
        has_api_drift: true,
        drift_verified: schema,
        feedback_aligned: true,
      },
      devops: {
        passing: audit,
        pipeline_verified: true,
        security_audited: audit,
        ham_checked: true,
      },
      ibp: {
        passing: planning,
        synthesis_required: cost === 0,
        budget_remaining_tokens: Math.max(0, limit - spent),
      },
    },
  };
  return { report, limit, spent };
}

function MaskedHistory() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? 'Hide masked history' : 'Review masked history'}
      </button>
      {open && (
        <p>
          20:41 · Runner H••47 · Active quarantine after repeated denials. No evidence links this
          runner to the edit. History is read-only.
        </p>
      )}
    </div>
  );
}

export function ReadinessPractice() {
  const [role, setRole] = useState<Role>('developer');
  const [schema, setSchema] = useState(false);
  const [audit, setAudit] = useState(false);
  const [cost, setCost] = useState(0);
  const [extension, setExtension] = useState<Extension>('none');
  const [paused, setPaused] = useState(true);
  const { report, limit, spent } = practiceReport(schema, audit, cost, extension, paused);
  const { summary, commit, breaker } = readinessSummary(report);
  const over = spent > limit;
  function reset() {
    setRole('developer');
    setSchema(false);
    setAudit(false);
    setCost(0);
    setExtension('none');
    setPaused(true);
  }
  const advice = !schema
    ? 'Compare the revised interface with its schema tests.'
    : !audit
      ? 'The build passed. The security audit is still missing.'
      : !cost
        ? 'Record a planning report within the remaining budget.'
        : over
          ? extension === 'pending'
            ? 'Only an admin can decide the pending budget request.'
            : extension === 'rejected'
              ? 'The budget increase was rejected. Reset to compare a smaller report.'
              : 'The planning report exceeds its budget. Request 300 more tokens.'
          : breaker
            ? 'All prerequisites pass. The sandbox is still paused.'
            : 'The tracker is clear. Every tool call still needs its own authorization.';
  return (
    <section aria-label="Readiness practice" className="fg-practice">
      <div className="fg-practice-head">
        <strong>REQ-42 · Can the team commit the fix?</strong>
        <button type="button" onClick={reset}>
          Reset practice
        </button>
      </div>
      <p>
        Fictional gateway records. Use the connected console’s readiness rules without signing in or
        sending a request.
      </p>
      <div className="fg-practice-result" role="status">
        <strong>Commit prerequisites · {commit}</strong>
        <span>Sandbox · {breaker ? 'Paused' : 'Available for review'}</span>
        <p>{advice}</p>
      </div>
      <div className="fg-practice-gates">
        {summary.map((group) => (
          <div key={group.name}>
            <span>{group.name}</span>
            <strong data-state={gateState(group.passing)}>
              <span aria-hidden="true">
                {group.passing === true ? '✓' : group.passing === false ? '!' : '?'}
              </span>{' '}
              {gateState(group.passing)}
            </strong>
          </div>
        ))}
      </div>
      <div className="fg-practice-grid">
        <div>
          <strong>1 · Change the incoming evidence</strong>
          <p>The build and unit tests passed. Select the independent records that arrived.</p>
          <label>
            <input type="checkbox" checked={schema} onChange={(e) => setSchema(e.target.checked)} />
            Schema tests confirm the API change
          </label>
          <label>
            <input type="checkbox" checked={audit} onChange={(e) => setAudit(e.target.checked)} />
            Security audit passed
          </label>
          <label>
            <input type="checkbox" checked={paused} onChange={(e) => setPaused(e.target.checked)} />
            Sandbox breaker reported active
          </label>
          <small>
            These inputs model events outside the selected role. They grant no permissions.
          </small>
        </div>
        <div>
          <label>
            Practice role
            <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="developer">Developer</option>
              <option value="admin">Admin</option>
              <option value="auditor">Auditor</option>
            </select>
          </label>
          <strong>2 · Planning budget</strong>
          <p>
            {spent} of {limit} tokens used ·{' '}
            {over ? spent - limit + ' over budget' : limit - spent + ' remaining'}
          </p>
          {role === 'auditor' ? (
            <p>
              Auditor view · inspect tracker state. No planning or budget changes. Quarantine
              history is restricted.
            </p>
          ) : (
            <>
              {cost === 0 ? (
                <>
                  <p>
                    Choose a planning report. Both meet the example’s content requirement. Costs are
                    illustrative.
                  </p>
                  <div className="fg-practice-actions">
                    <button type="button" onClick={() => setCost(300)}>
                      Brief · 300 tokens
                    </button>
                    <button type="button" onClick={() => setCost(900)}>
                      Detailed · 900 tokens
                    </button>
                  </div>
                </>
              ) : (
                <p>{cost === 300 ? 'Brief' : 'Detailed'} report recorded.</p>
              )}
              {over && extension === 'none' && (
                <button type="button" onClick={() => setExtension('pending')}>
                  Request 300 more tokens
                </button>
              )}
              {role === 'admin' && extension === 'pending' && (
                <div className="fg-practice-actions">
                  <button type="button" onClick={() => setExtension('approved')}>
                    Approve 300 tokens
                  </button>
                  <button type="button" onClick={() => setExtension('rejected')}>
                    Reject increase
                  </button>
                </div>
              )}
            </>
          )}
          {extension !== 'none' && <p>Budget request · {extension}</p>}
          {role === 'admin' ? (
            <MaskedHistory />
          ) : (
            role === 'developer' && (
              <small>
                Switch to Admin to review budget requests and masked quarantine history.
              </small>
            )
          )}
        </div>
      </div>
      <div className="fg-references">
        <Source path={source + 'lib/readiness.ts'}>Shared readiness logic</Source>
        <Source path={source + 'connected/AgentReadiness.tsx'}>Connected console</Source>
        <Source path="apps/secure-gateway/src/index.ts">Gateway routes</Source>
        <Source path="apps/secure-gateway/src/compliance-trackers.ts">Budget tracker</Source>
        <Source path={practice + 'ReadinessPractice.test.tsx'}>Practice tests</Source>
        <Source path={source + 'connected/ConnectedApp.test.tsx'}>Role tests</Source>
      </div>
    </section>
  );
}
