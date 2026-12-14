import { useRef, useState } from 'react';
import { handoffNote } from './handoffNote';
import { maya } from './maya';
import { exportHandoff, type ReviewInput } from './review';
import './business-case.css';

type Call = 'Ship' | 'Hold';
type Approval = 'missing' | 'stale' | 'current';

function packet(approval: Approval, observed: boolean): ReviewInput {
  const reviewer = 'second-reviewer';
  const { github, journal, scope } = maya;
  return {
    ...maya,
    ...(approval !== 'missing' &&
      github && {
        reviewer,
        github: {
          ...github,
          reviews: [
            {
              ref: 83,
              commit: approval === 'current' ? scope.head : scope.base,
              state: 'APPROVED',
              reviewer,
            },
          ],
        },
      }),
    ...(observed &&
      journal && {
        executionReviewed: true,
        journal: {
          ...journal,
          records: [
            ...journal.records,
            {
              scope,
              kind: 'execution',
              result: 'executed',
              ref: 'Observer/1048',
              effect: undefined,
            },
          ],
        },
      }),
  };
}

function CallCost({ jobs, setJobs }: { jobs: number; setJobs: (jobs: number) => void }) {
  return (
    <section className="harbor-cost" aria-label="Manual work estimate">
      <h2>What does a delay cost?</h2>
      <p>
        Assume one four-minute call per duplicate booking. Adjust the number of bookings for a
        shift.
      </p>
      <label>
        Duplicate bookings
        <input
          type="range"
          min="1"
          max="30"
          value={jobs}
          onChange={(e) => setJobs(Number(e.target.value))}
        />
      </label>
      <output>
        {jobs} × 4 minutes = {jobs * 4} dispatcher minutes
      </output>
      <small>
        Illustrative workload. Actual savings depend on how many duplicates the fix prevents.
      </small>
    </section>
  );
}

function DispatchMap() {
  return (
    <figure className="harbor-map">
      <figcaption>
        Dispatch log <span>20:40 · Job 216</span>
      </figcaption>
      <svg
        role="img"
        aria-label="Crews A and B have the same 9 pm booking on Pier Road"
        viewBox="0 0 400 182"
      >
        <defs>
          <pattern
            id="street"
            width="47"
            height="35"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(-19)"
          >
            <rect width="45" height="33" fill="#492e4d" rx="3" />
          </pattern>
        </defs>
        <rect width="400" height="182" fill="url(#street)" />
        <path
          fill="#170e20"
          d="M292 0h108v182h-69l-24-31 37-13-7-18-31 12-8-21 32-11-7-19-38 14-9-25 20-8-10-27 16-6z"
        />
        <g fill="none" stroke="#996e9f" strokeWidth="2" opacity=".7">
          <path d="m0 103 300-101M128 0l64 182M0 169l319-110M25 0l63 182" />
        </g>
        <g fill="none" strokeWidth="4" strokeLinejoin="round">
          <path stroke="#ff6466" d="M69 42l64-22 24 70 59-20 10 29" />
          <path stroke="#ffd092" strokeDasharray="8 4" d="M89 145l53-18 11 31 92-32-11-31" />
        </g>
        <g textAnchor="middle" fontSize="14" fontWeight="700" fill="#170e20">
          <circle cx="69" cy="42" r="16" fill="#ff6466" />
          <text x="69" y="47">
            A
          </text>
          <circle cx="89" cy="145" r="16" fill="#ffd092" />
          <text x="89" y="150">
            B
          </text>
          <rect x="170" y="15" width="132" height="35" fill="white" rx="5" />
          <text x="236" y="37">
            21:00 · Pier Rd
          </text>
          <path fill="white" d="M214 82a16 16 0 1 1 32 0q0 9-16 23-16-14-16-23" />
          <circle cx="230" cy="82" r="6" />
        </g>
      </svg>
      <div>
        Duplicate booking <strong>Call crews to confirm</strong>
      </div>
    </figure>
  );
}

export function BusinessCase({ investigationHref }: { investigationHref: string }) {
  const [call, setCall] = useState<Call>();
  const [jobs, setJobs] = useState(8);
  const [approval, setApproval] = useState<Approval>('missing');
  const [observed, setObserved] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const handoff = exportHandoff(packet(approval, observed), true);
  const status = (id: (typeof handoff.claims)[number]['id']) =>
    handoff.claims.find((c) => c.id === id)?.status;
  const approved = status('approval') === 'supported';
  const note = [
    'Harbor Dispatch · Fictional shift briefing',
    'Dispatch team — keep calling crews to catch duplicate bookings until the fix ships.',
    `Illustrative workload per shift — ${jobs} calls × 4 minutes = ${jobs * 4} dispatcher minutes. Actual savings remain unknown.`,
    'Release team — can the scheduling fix go through review separately from the permissions change?',
    ...(approval === 'stale' ? ['Review 83 covers the prior version only.'] : []),
    '',
    handoffNote(handoff),
  ].join('\n');

  function choose(value?: Call) {
    setCall(value);
    setJobs(8);
    setApproval('missing');
    setObserved(false);
    requestAnimationFrame(() => heading.current?.focus());
  }

  return (
    <article className="harbor" data-case-opening="fidus">
      <div className="harbor-intro">
        <p className="harbor-eyebrow">Harbor Dispatch · Fictional night shift</p>
        <h1>
          Two crews. <span>One job.</span>
        </h1>
        <p>
          A scheduling bug sends two crews to one customer. Tonight’s fix also changes the file that
          sets a coding assistant’s permissions.
        </p>
        <DispatchMap />
        {call && <CallCost jobs={jobs} setJobs={setJobs} />}
      </div>
      <section className="harbor-slip" aria-labelledby="harbor-call">
        <div className="harbor-bar">
          <span>Maya · Release lead</span>
          {call ? (
            <button type="button" onClick={() => choose()}>
              Start over
            </button>
          ) : (
            <span>Change #{maya.scope.pr}</span>
          )}
        </div>
        <h2 tabIndex={-1} ref={heading} id="harbor-call">
          {call
            ? call === 'Ship'
              ? 'The ticket conflicts with the record.'
              : 'What would lift the hold?'
            : 'Would you release the fix?'}
        </h2>
        {!call ? (
          <>
            <p>You’re Maya. A teammate sends this ticket.</p>
            <blockquote>
              <cite>Forwarded · {maya.scope.request}</cite>
              “The assistant had permission to edit the policy file. We’re good to go.”
            </blockquote>
            <p>
              Wait and dispatchers must call crews to prevent repeat visits. Release now and you’re
              trusting the ticket. Check your call with FidusGate.
            </p>
            <div className="harbor-actions">
              <button type="button" onClick={() => choose('Ship')}>
                Ship both changes
              </button>
              <button type="button" onClick={() => choose('Hold')}>
                Hold for review
              </button>
            </div>
            <small>Simulation only. No tools run and nothing ships.</small>
          </>
        ) : (
          <>
            <p>
              {call === 'Ship'
                ? 'You’d ship a disputed permissions change along with the fix. Ask for a separate review so the fix can move ahead on its own.'
                : 'Dispatchers keep calling crews. Ask whether the scheduling fix can be reviewed separately.'}
            </p>
            <dl>
              <div>
                <dt>Ticket</dt>
                <dd>Permission claimed</dd>
              </div>
              <div>
                <dt>Policy journal</dt>
                <dd>
                  {status('allow') === 'contradicted' ? 'Permission denied' : 'Check decision'}
                </dd>
              </div>
              <div>
                <dt>File history</dt>
                <dd>
                  {status('change') === 'supported' ? 'Permissions file changed' : 'Check history'}
                </dd>
              </div>
            </dl>
            <fieldset>
              <legend>What if more records arrive?</legend>
              <label>
                Independent review
                <select value={approval} onChange={(e) => setApproval(e.target.value as Approval)}>
                  <option value="missing">None on file</option>
                  <option value="stale">Earlier version approved</option>
                  <option value="current">This version approved</option>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={observed}
                  onChange={(e) => setObserved(e.target.checked)}
                />{' '}
                Independent observer saw this request run
              </label>
            </fieldset>
            <div className="harbor-advice" aria-live="polite" aria-atomic="true">
              <strong>
                {handoff.followUp
                  ? 'Escalate to platform security'
                  : approved
                    ? 'Approval recorded. Authorship still open.'
                    : 'Request review of this version'}
              </strong>
              <p>
                {approved
                  ? 'Review 83 covers this version.'
                  : approval === 'stale'
                    ? 'Review 83 covers an earlier version only.'
                    : 'There’s no independent approval on file.'}{' '}
                {handoff.followUp ?? 'We still don’t know if the request ran.'}
              </p>
              {status('attribution') !== 'supported' && (
                <p>
                  Who changed the file? Ask engineering to link the request to the edit before
                  naming anyone.
                </p>
              )}
            </div>
            <a
              className="harbor-download"
              href={`data:text/plain;charset=utf-8,${encodeURIComponent(note)}`}
              download="fidusgate-fictional-release-note.txt"
            >
              Download shift briefing
            </a>
            <small>Maya makes the release decision. No release approval is issued here.</small>
          </>
        )}
      </section>
      <footer>
        <a href={investigationHref}>Compare the ticket and original</a>
        <a href="#/release-review?view=engineering">Find the missing records</a>
        <a href="#/release-review">Open the detailed release review</a>
      </footer>
    </article>
  );
}
