import { useRef, useState } from 'react';
import { handoffNote } from './handoffNote';
import { maya } from './maya';
import { exportHandoff, type ReviewInput } from './review';
import './business-case.css';

type Call = 'use' | 'wait';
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

function DispatchMap({ call }: { call?: Call }) {
  return (
    <section aria-label="Harbor Dispatch night shift" className="harbor-map">
      <svg viewBox="0 0 1000 360" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <pattern
            id="blocks"
            patternUnits="userSpaceOnUse"
            width="106"
            height="62"
            patternTransform="rotate(-14)"
          >
            <rect width="102" height="57" rx="4" fill="#382541" />
            <path
              d="M4 5h32v11H19v14H4z M44 4h21v46H44zM71 4h25v19H71zM71 29h25v20H71zM4 36h32v13H4z"
              fill="#442d4d"
            />
          </pattern>
          <pattern id="waves" patternUnits="userSpaceOnUse" width="46" height="13">
            <path d="M0 3q11 6 23 0t23 0" fill="none" stroke="#654465" strokeWidth="1.5" />
          </pattern>
          <path
            id="water"
            d="M-1 340L142 304 164 336 270 307 284 322 334 306 350 320 454 288 465 308 609 269 622 290 659 280 676 299 807 263 831 274 1001 225V361H-1Z"
          />
        </defs>
        <rect width="1000" height="360" fill="url(#blocks)" />
        <g fill="none" stroke="#6b4c76" strokeWidth="3" vectorEffect="non-scaling-stroke">
          <path d="M-5 246 228 187 269 246 430 206 391 133 577 87 627 171 777 137 847 242 1000 202" />
          <path d="M40 0 168 260 323 221 361 295 754 193 765 220 930 178 990 275" />
          <path d="M0 118 475 0 M99 321 477 229 503 269 680 223 597 0 M843 0 927 179 M0 291 408 187" />
          <path d="M222 -3 285 113 350 97 419 260 M749 0 769 49 618 86 583 8 M432 283 1000 132" />
        </g>
        <path
          fill="#4d3758"
          stroke="#82648c"
          strokeWidth="3"
          d="M318 23 385 8 399 40 334 56Z M111 176 174 160 184 191 128 205Z M737 268 792 253 831 311 767 340Z"
        />
        <use href="#water" fill="#120e22" />
        <use href="#water" fill="url(#waves)" opacity=".46" />
        <g fill="none" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
          <path
            vectorEffect="non-scaling-stroke"
            stroke="#ff6669"
            d="M160 255 323 221 340 253 447 226 462 253 500 241"
          />
          <path
            vectorEffect="non-scaling-stroke"
            stroke="#ffd496"
            strokeDasharray="10 8"
            d="M840 232 747 253 698 158 627 171 641 201 500 241"
          />
        </g>
      </svg>
      <div className="harbor-title">
        <div>
          <p className="harbor-eyebrow">Harbor Dispatch · Fictional night shift</p>
          <h1>
            Two crews. <span>One job.</span>
          </h1>
        </div>
        <span className="harbor-clock">20:40 · Night shift</span>
      </div>
      <span className="harbor-crew crew-a">Crew A</span>
      <span className="harbor-crew crew-b">Crew B</span>
      <div className="harbor-pin">
        <span>{call ? 'Call both crews' : 'Double booking'}</span>
        <strong>Pier Rd · 21:00</strong>
      </div>
      <span className="harbor-wharf">South harbor</span>
    </section>
  );
}

export function BusinessCase() {
  const [call, setCall] = useState<Call>();
  const [jobs, setJobs] = useState(8);
  const [approval, setApproval] = useState<Approval>('missing');
  const [observed, setObserved] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const handoff = exportHandoff(packet(approval, observed), true);
  const status = (id: (typeof handoff.claims)[number]['id']) =>
    handoff.claims.find((c) => c.id === id)?.status;
  const approved = status('approval') === 'supported';
  const decision = status('allow') === 'contradicted' ? 'Permission denied' : 'Check decision';
  const effect = status('change') === 'supported' ? 'The rules changed' : 'Check history';
  const advice = handoff.followUp
    ? 'Ask the security team to investigate'
    : approved
      ? 'A second person approved this update'
      : 'Ask a second person to review this update';
  const approvalText = approved
    ? 'A second reviewer approved this version. That doesn’t explain who changed the rules.'
    : approval === 'stale'
      ? 'The approval covers an earlier version only.'
      : 'There’s no record of a second person approving this update.';
  const observation = handoff.followUp
    ? 'A separate record says the system carried out the action it had refused. Keep the rule change on hold and ask security to reconcile the two records.'
    : 'We know the system said no. We don’t know whether it carried out the action anyway.';
  const attribution =
    'Who changed the rules? The records don’t say. Ask the software team to trace the change.';
  const next =
    'Ask for the scheduling fix separately. Keep people in charge of changes to the assistant’s authority.';
  const note = [
    'Harbor Dispatch · Fictional shift briefing',
    'Keep calling crews to catch duplicate bookings until the scheduling fix is in use.',
    `Example workload per shift — ${jobs} calls × 4 minutes = ${jobs * 4} dispatcher minutes. Actual savings remain unknown.`,
    next,
    '',
    'The team lets an AI assistant draft software changes. People decide which actions it may take.',
    `The assistant asked to change its own rules. ${decision}. ${effect}.`,
    `${advice}.`,
    approvalText,
    observation,
    ...(status('attribution') !== 'supported' ? [attribution] : []),
    '',
    'Technical records for the software team',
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
      <DispatchMap call={call} />
      <section className="harbor-slip" aria-labelledby="harbor-call">
        <div className="harbor-bar">
          <span>Job 216 · One customer booked twice</span>
          {call ? (
            <button type="button" onClick={() => choose()}>
              Start over
            </button>
          ) : (
            <span>You decide · Update #{maya.scope.pr}</span>
          )}
        </div>
        <div className="harbor-lead">
          <h2 tabIndex={-1} ref={heading} id="harbor-call">
            {call
              ? call === 'use'
                ? 'The team was mistaken.'
                : 'You caught a mistake.'
              : 'Use the update tonight?'}
          </h2>
          {!call ? (
            <p>
              You run dispatch. Your team uses an AI assistant that drafts software changes. People
              decide what it may do. Tonight’s fix for double bookings also changes the assistant’s
              rules.
            </p>
          ) : (
            <p>
              {call === 'use'
                ? 'You could prevent repeat visits, but you’d also accept a rule change based on a mistaken message.'
                : 'Dispatchers must keep calling crews. You’ve bought time to check the rule change.'}{' '}
              {next}
            </p>
          )}
        </div>
        {!call ? (
          <>
            <blockquote>
              <cite>From the software team</cite>
              “The assistant had permission to change its own rules. We’re good to go.”
            </blockquote>
            <div className="harbor-choice">
              <p>
                Waiting means calling crews to prevent repeat visits. Choose, then let FidusGate
                check the team’s claim.
              </p>
              <div className="harbor-actions">
                <button type="button" onClick={() => choose('use')}>
                  Use it now
                </button>
                <button type="button" onClick={() => choose('wait')}>
                  Wait for review
                </button>
              </div>
            </div>
            <small>Practice only. Your choice won’t change any software.</small>
          </>
        ) : (
          <>
            <dl>
              <div>
                <dt>Team message</dt>
                <dd>Permission granted</dd>
              </div>
              <div>
                <dt>System’s answer</dt>
                <dd>{decision}</dd>
              </div>
              <div>
                <dt>What happened</dt>
                <dd>{effect}</dd>
              </div>
            </dl>
            <CallCost jobs={jobs} setJobs={setJobs} />
            <fieldset>
              <legend>What if more records arrive?</legend>
              <label>
                Second reviewer
                <select value={approval} onChange={(e) => setApproval(e.target.value as Approval)}>
                  <option value="missing">No approval on file</option>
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
                A separate record shows the system carried out the assistant’s request
              </label>
            </fieldset>
            <div
              className="harbor-advice"
              data-investigate={Boolean(handoff.followUp)}
              aria-live="polite"
              aria-atomic="true"
            >
              <strong>{advice}</strong>
              <p>{approvalText}</p>
              <p>{observation}</p>
              {status('attribution') !== 'supported' && <p>{attribution}</p>}
            </div>
            <a
              className="harbor-download"
              href={`data:text/plain;charset=utf-8,${encodeURIComponent(note)}`}
              download="fidusgate-fictional-release-note.txt"
            >
              Download shift briefing
            </a>
            <small>
              You decide whether to use the update. FidusGate only reports what the records show.
            </small>
          </>
        )}
      </section>
      <footer>
        <details>
          <summary>How does FidusGate check the team’s claim?</summary>
          <p>
            FidusGate compares the team’s message with the original permission decision for the same
            update. It checks what changed and whether a second person approved that exact version.
            Even when those records agree, they can’t tell us who made the change.
          </p>
          <p>
            Try adding a separate account of what happened. If the system carried out an action it
            refused, the briefing asks the security team to investigate. All records in this
            exercise are fictional.
          </p>
        </details>
        <a
          href="https://github.com/SafetyMP/FidusGate/blob/main/docs/guides/protected-change-review.md"
          target="_blank"
          rel="noopener noreferrer"
        >
          Technical documentation <span aria-hidden="true">↗</span>
        </a>
      </footer>
    </article>
  );
}
