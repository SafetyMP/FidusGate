import { useRef, useState } from 'react';
import { casePacket } from '../caseRecords';
import { DEMO_DECISIONS, verifyDemoReceipt } from '../index';
import { receiptClaims } from '../receiptClaims';
import { type Option, sample } from './EngineeringCase';
import { engineeringRequest } from './engineering';
import { maya } from './maya';
import { exportHandoff, type ReviewInput } from './review';
import './business-case.css';

type Call = 'use' | 'wait';
type Approval = 'missing' | 'stale' | 'current';

function packet(source: Option, approval: Approval, observed: boolean): ReviewInput {
  if (source !== 'exact') return sample(source);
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

function DispatchMap({ call, crew, briefing }: { call?: Call; crew?: Crew; briefing: boolean }) {
  return (
    <section aria-label="Harbor Dispatch night shift" className="harbor-map" data-crew={crew}>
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
        <span className="harbor-clock">{briefing ? '20:50' : '20:40'} · Night shift</span>
      </div>
      <span className="harbor-crew crew-a">{crew === 'B' ? 'A · Hill St' : 'Crew A'}</span>
      <span className="harbor-crew crew-b">{crew === 'A' ? 'B · Hill St' : 'Crew B'}</span>
      <div className="harbor-pin">
        <span>{crew ? `Crew ${crew} confirmed` : call ? 'Call both crews' : 'Double booking'}</span>
        <strong>Pier Rd · {crew ? schedule[crew].pier : '21:00'}</strong>
      </div>
      <span className="harbor-wharf">South harbor</span>
    </section>
  );
}

type Crew = 'A' | 'B';
type Plan = 'wait' | 'split';
const schedule = {
  A: {
    pier: '21:00',
    hill: '21:30',
    customer: 'Hill Street',
    arrival: '21:30',
    late: 15,
    other: 'B',
  },
  B: { pier: '21:08', hill: '21:15', customer: 'Pier Road', arrival: '21:08', late: 8, other: 'A' },
} as const;
function CustomerCall({ crew }: { crew: Crew }) {
  const trip = schedule[crew];
  const [reply, setReply] = useState<'wait' | 'decline'>();
  return (
    <section className="harbor-customer" aria-label="Customer call">
      <p role="status">
        <strong>Dispatch must call {trip.customer}.</strong> Crew {crew} goes to Pier Road at{' '}
        {trip.pier}. Crew {trip.other} goes to Hill Street at {trip.hill}.
      </p>
      <p>
        Offer the {trip.customer} customer a {trip.arrival} visit, {trip.late} minutes late. Try
        their response.
      </p>
      <div className="harbor-actions">
        <button type="button" aria-pressed={reply === 'wait'} onClick={() => setReply('wait')}>
          They can wait
        </button>
        <button
          type="button"
          aria-pressed={reply === 'decline'}
          onClick={() => setReply('decline')}
        >
          They need the original time
        </button>
      </div>
      {reply && (
        <p role="status">
          {reply === 'wait'
            ? `${trip.customer} accepts ${trip.arrival}. Dispatch can confirm both visits and cancel the duplicate.`
            : `Switch to crew ${trip.other} for Pier Road to keep the ${trip.customer} promise. Dispatch will need to call ${schedule[trip.other].customer} instead.`}
        </p>
      )}
    </section>
  );
}

const sources = { receipt: 'Receipt only', other: 'Check ALT-42', exact: 'Check FG-1048' } as const;
const questionText = {
  request: 'Did the system receive this exact request?',
  allow: 'Did the system give permission?',
  execution: 'Did the system carry out the action?',
  attribution: 'Can anyone link that action to the rule change?',
  approval: 'Did a second person approve this version?',
  change: 'Did the protected rules change?',
};
const archive = DEMO_DECISIONS.find((r) => r.id === maya.scope.request);
function SignatureCheck() {
  const [copy, setCopy] = useState<'received' | 'original'>('received');
  const [result, setResult] = useState('');
  const [pending, setPending] = useState(false);
  const [show, setShow] = useState(false);
  async function compare() {
    if (!archive) return;
    setPending(true);
    try {
      const checks = await Promise.all([
        verifyDemoReceipt(casePacket(archive, copy)),
        verifyDemoReceipt(casePacket(archive, 'original')),
      ]);
      const claims = receiptClaims(checks[0], checks[1]);
      setResult(
        claims.conflictingCopies
          ? 'The forwarded copy fails. The original denial matches the demo key. Both carry the same signature.'
          : copy === 'original' && claims.archivedDenial && checks[0].status === 'valid'
            ? 'Both checks match. The original records a denial. This checks the same document twice.'
            : 'The comparison is inconclusive. Ask security for an independently checked original.',
      );
    } catch {
      setResult('Verification unavailable. Retry the check.');
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="harbor-technical">
      <button type="button" aria-expanded={show} onClick={() => setShow(!show)}>
        {show ? 'Return to dispatch review' : 'Technical · Inspect signatures'}
      </button>
      {show && (
        <section aria-label="Technical signature comparison">
          <p>
            Compare one signed decision against the archive using the public demo key. A signature
            checks the contents. It cannot identify the update or who changed the rules.
          </p>
          <label>
            Decision copy
            <select
              value={copy}
              disabled={pending}
              onChange={(e) => {
                setResult('');
                setCopy(e.target.value === 'original' ? 'original' : 'received');
              }}
            >
              <option value="received">Forwarded copy · Allow</option>
              <option value="original">Original copy · Deny</option>
            </select>
          </label>
          <button type="button" disabled={pending} onClick={compare}>
            {pending ? 'Checking…' : 'Compare signed copies'}
          </button>
          <p role="status">{result || 'Ready to compare the selected copy.'}</p>
        </section>
      )}
    </div>
  );
}

export function BusinessCase() {
  const [source, setSource] = useState<Option>('receipt');
  const [brief, setBrief] = useState(false);
  const [crew, setCrew] = useState<Crew>();
  const [plan, setPlan] = useState<Plan>();
  const matched = source === 'exact';
  function clearBrief() {
    setBrief(false);
    setCrew(undefined);
    setPlan(undefined);
  }

  const [call, setCall] = useState<Call>();
  const [jobs, setJobs] = useState(8);
  const [approval, setApproval] = useState<Approval>('missing');
  const [observed, setObserved] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const handoff = exportHandoff(packet(source, approval, observed), true);
  const status = (id: (typeof handoff.claims)[number]['id']) =>
    handoff.claims.find((c) => c.id === id)?.status;
  const approved = status('approval') === 'supported';
  const decision = status('allow') === 'contradicted' ? 'Permission denied' : 'Permission unknown';
  const effect = status('change') === 'supported' ? 'The rules changed' : 'Check history';
  const questions = engineeringRequest(handoff).outstanding;
  const advice = !matched
    ? 'Find the decision for FG-1048'
    : handoff.followUp
      ? 'Ask the security team to investigate'
      : approved
        ? 'A second person approved this update'
        : 'Ask a second person to review this update';
  const approvalText = approved
    ? 'A second reviewer approved this version. That doesn’t explain who changed the rules.'
    : approval === 'stale'
      ? 'The approval covers an earlier version only.'
      : 'There’s no record of a second person approving this update.';
  const observation = !matched
    ? 'A receipt alone cannot tie the decision to tonight’s update.'
    : handoff.followUp
      ? 'A separate record says the system carried out the action it had refused. Keep the rule change on hold and ask security to reconcile the two records.'
      : 'We know the system said no. We don’t know whether it carried out the action anyway.';
  const attribution =
    'Who changed the rules? The records don’t say. Ask the software team to trace the change.';
  const next =
    'Ask for the scheduling fix separately. Keep people in charge of changes to the assistant’s authority.';
  function choose(value?: Call) {
    clearBrief();
    setSource('receipt');
    setCall(value);
    setJobs(8);
    setApproval('missing');
    setObserved(false);
    requestAnimationFrame(() => heading.current?.focus());
  }

  return (
    <article className="harbor" data-case-opening="fidus">
      <DispatchMap briefing={brief} call={call} crew={crew} />
      <section className="harbor-slip" aria-labelledby="harbor-call">
        <div className="harbor-bar">
          <span>Job 216 · One customer booked twice</span>
          <SignatureCheck />
          {call ? (
            <button type="button" onClick={() => choose()}>
              Start over
            </button>
          ) : (
            <span>Update #{maya.scope.pr}</span>
          )}
        </div>
        <div className="harbor-lead">
          <h2 tabIndex={-1} ref={heading} id="harbor-call">
            {call ? 'Maya checks the claim' : 'Use the update tonight?'}
          </h2>
          {!call ? (
            <p>
              You run dispatch. You catch double bookings by phone. Now the next visit on Hill
              Street is at risk. Your AI assistant can draft software fixes. People set its limits.
            </p>
          ) : (
            <p>
              {call === 'use'
                ? 'You want fewer calls. Using the fix would also put new permissions into effect. Maya, who approves updates, checks the team’s claim first.'
                : 'You keep calling crews. Maya, who approves updates, checks whether the assistant had permission to change its own rules.'}
            </p>
          )}
        </div>
        {!call ? (
          <>
            <blockquote>
              <cite>From the software team</cite>
              “We bundled the fix with new rules for the AI. It had permission to change them.”
            </blockquote>
            <div className="harbor-choice">
              <p>Take both changes to cut future calls or keep checking by phone?</p>
              <div className="harbor-actions">
                <button type="button" onClick={() => choose('use')}>
                  Use it now
                </button>
                <button type="button" onClick={() => choose('wait')}>
                  Wait for review
                </button>
              </div>
            </div>
            <small>Test the claim with FidusGate. No software will change.</small>
          </>
        ) : (
          <>
            <section className="harbor-records" aria-label="Maya’s investigation">
              <p>
                <strong>Update 42 · Request FG-1048</strong> — Match both numbers to the original
                decision.
              </p>
              <div className="harbor-actions">
                {(Object.keys(sources) as Option[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={key === source}
                    onClick={() => {
                      if (source === key) return;
                      clearBrief();
                      setSource(key);
                      setApproval('missing');
                      setObserved(false);
                    }}
                  >
                    {sources[key]}
                  </button>
                ))}
              </div>
              <p role="status">
                <strong>
                  {questions.length} open {questions.length === 1 ? 'question' : 'questions'}.
                </strong>{' '}
                {matched
                  ? 'FG-1048 matches update 42. The system refused the change. Check separately whether the action took place.'
                  : source === 'other'
                    ? 'Wrong request. Both entries belong to ALT-42. Try the record for FG-1048.'
                    : 'The receipt has no request or update number. Look up the original decision.'}
              </p>
              <details>
                <summary>Which questions remain?</summary>
                <ul>
                  {questions.map((item) => (
                    <li key={item.claim}>{questionText[item.claim]}</li>
                  ))}
                </ul>
              </details>
            </section>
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
            <CallCost
              jobs={jobs}
              setJobs={(value) => {
                clearBrief();
                setJobs(value);
              }}
            />
            <fieldset disabled={!matched}>
              <legend>What if more records arrive?</legend>
              {!matched && <p>Match the request first to compare approvals and actions.</p>}
              <label>
                Second reviewer
                <select
                  value={approval}
                  onChange={(e) => {
                    clearBrief();
                    setApproval(e.target.value as Approval);
                  }}
                >
                  <option value="missing">No approval on file</option>
                  <option value="stale">Earlier version approved</option>
                  <option value="current">This version approved</option>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={observed}
                  onChange={(e) => {
                    clearBrief();
                    setObserved(e.target.checked);
                  }}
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
              {matched && (
                <p>
                  {call === 'use'
                    ? 'Taking both changes on the team’s word would put disputed permissions into use.'
                    : 'Waiting gives Maya time to challenge the permission claim. Dispatch still has to call the crews.'}
                </p>
              )}
              <p>{approvalText}</p>
              <p>{observation}</p>
              {status('attribution') !== 'supported' && <p>{attribution}</p>}
            </div>
            <section className="harbor-brief" aria-label="Shift handoff">
              {!brief ? (
                <button className="harbor-action" type="button" onClick={() => setBrief(true)}>
                  Brief the next dispatcher
                </button>
              ) : (
                <>
                  <h2>20:50 · Ten minutes to the first visit</h2>
                  <p>
                    Maya reports <strong>{decision.toLowerCase()}</strong>. {advice}.{' '}
                    {matched ? next : 'Keep the update on hold until the request is matched.'}
                  </p>
                  <p>
                    Allow {jobs * 4} minutes for {jobs} confirmation calls this shift. A second
                    customer on Hill Street expects a crew at 21:15. Crew A can reach either job on
                    time.
                  </p>
                  <fieldset className="harbor-itinerary">
                    <legend>Choose a crew for Pier Road</legend>
                    {(['A', 'B'] as Crew[]).map((id) => (
                      <button
                        type="button"
                        key={id}
                        aria-label={`Confirm crew ${id}`}
                        aria-pressed={crew === id}
                        onClick={() => {
                          setCrew(id);
                          setPlan(undefined);
                        }}
                      >
                        <strong>Confirm crew {id}</strong>
                        <span>Pier Rd · {schedule[id].pier}</span>
                        <span>Hill St · {schedule[id].hill}</span>
                      </button>
                    ))}
                  </fieldset>
                  {crew && (
                    <>
                      <CustomerCall key={crew} crew={crew} />
                      <p>What should the software team do next?</p>
                      <div className="harbor-actions">
                        <button
                          type="button"
                          aria-pressed={plan === 'wait'}
                          onClick={() => setPlan('wait')}
                        >
                          Wait on both changes
                        </button>
                        <button
                          type="button"
                          aria-pressed={plan === 'split'}
                          onClick={() => setPlan('split')}
                        >
                          Request the fix alone
                        </button>
                      </div>
                      {plan && (
                        <div className="harbor-advice" role="status">
                          <strong>
                            {plan === 'split'
                              ? 'Review the scheduling fix separately'
                              : 'Continue manual checks'}
                          </strong>
                          <p>
                            {plan === 'split'
                              ? 'The team must prepare a new version. Get fresh approval before using it. Until then, keep calling crews.'
                              : `Budget ${jobs * 4} minutes again next shift if the same number of duplicate bookings returns.`}
                          </p>
                          <p>
                            {handoff.followUp
                              ? 'Security still needs to explain why a refused action was observed.'
                              : matched
                                ? 'Keep the rule change on hold while the team traces the edit.'
                                : 'Maya still needs the original decision for FG-1048.'}{' '}
                            The records don’t identify who changed the rules.
                          </p>
                          <p>
                            <strong>Would FidusGate help next shift?</strong> This route leaves{' '}
                            {schedule[crew].customer} {schedule[crew].late} minutes behind. Dispatch
                            should track late visits and call time to judge the scheduling fix.
                            FidusGate helps Maya review updates.
                          </p>
                          <p>
                            Maya can give two teams the same disputed updates. Compare her usual
                            review with FidusGate. Time how long each team takes to find the right
                            person to investigate. Keep the simpler review if it does as well.
                            Reject any speed gain that lets an unsupported update through.
                          </p>
                          <a
                            href="https://github.com/SafetyMP/SafetyMP/blob/main/docs/lessons/fidus.md"
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            SafetyMP · Why a denied request can still need investigation
                          </a>
                        </div>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    className="harbor-return"
                    onClick={() => {
                      clearBrief();
                      heading.current?.focus();
                    }}
                  >
                    Revise Maya’s briefing
                  </button>
                </>
              )}
            </section>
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
