import { useState } from 'react';
import { handoffNote } from './handoffNote';
import { maya } from './maya';
import { exportHandoff, type ReviewInput } from './review';
import './business-case.css';

export const caseTitle = 'Can we ship the scheduling fix?';

const approvalFiles = {
  original: 'Original packet',
  earlier: 'Approval on an earlier version',
  current: 'Approval on this exact version',
} as const;
type ApprovalFile = keyof typeof approvalFiles;

function packetFor(file: ApprovalFile): ReviewInput {
  if (file === 'original' || !maya.github) return maya;
  const reviewer = 'second-reviewer';
  return {
    ...maya,
    reviewer,
    github: {
      ...maya.github,
      reviews: [
        {
          ref: 83,
          commit: file === 'earlier' ? maya.scope.base : maya.scope.head,
          state: 'APPROVED',
          reviewer,
        },
      ],
    },
  };
}

export function BusinessCase({ investigationHref }: { investigationHref: string }) {
  const [file, setFile] = useState<ApprovalFile>('original');
  const [open, setOpen] = useState(false);
  const handoff = exportHandoff(packetFor(file), true);
  const { claims } = handoff;
  const noteHref = `data:text/plain;charset=utf-8,${encodeURIComponent(handoffNote(handoff))}`;
  const status = (id: (typeof claims)[number]['id']) =>
    claims.find((claim) => claim.id === id)?.status;

  return (
    <article className="business-case">
      <header className="study-intro" data-case-opening="fidus">
        <p className="study-kicker">Harbor Dispatch · Fictional example</p>
        <h1>{caseTitle}</h1>
        <p>
          Duplicate bookings mean dispatchers are still calling crews to prevent second visits.
          Maya, the release lead, has a fix. Shipping it would also change the file that controls
          what a coding assistant can do.
        </p>
      </header>
      <section className="study-body business-decision" aria-labelledby="case-decision">
        <h2 id="case-decision">Would you clear the change or hold the release?</h2>
        <p>
          A forwarded ticket says the assistant had permission to edit that file. Compare the
          original decision with the file history before you advise Maya.
        </p>
        <details
          className="business-findings"
          onToggle={(event) => setOpen(event.currentTarget.open)}
        >
          <summary>See what Maya can report</summary>
          <p>
            The ticket says yes. Check the original decision for permission and the file history for
            what changed.
          </p>
          <dl>
            <div>
              <dt>Original decision</dt>
              <dd>
                {status('allow') === 'contradicted'
                  ? 'The original decision says no.'
                  : status('allow') === 'supported'
                    ? 'The original decision says yes.'
                    : 'The records don’t establish what the original decision was.'}
              </dd>
            </div>
            <div>
              <dt>File history</dt>
              <dd>
                {status('change') === 'supported'
                  ? 'The permissions file changed.'
                  : 'The records don’t establish whether the permissions file changed.'}
              </dd>
            </div>
            {status('attribution') !== 'supported' && (
              <div>
                <dt>Who changed it?</dt>
                <dd>We don’t know who made the change.</dd>
              </div>
            )}
          </dl>
          {open && (
            <section className="business-handoff" aria-labelledby="business-handoff-title">
              <h3 id="business-handoff-title">Maya’s release note</h3>
              <p>
                Fictional example · Candidate {handoff.scope.head.slice(0, 8)} ·{' '}
                {handoff.scope.path}
              </p>
              <fieldset className="business-packets">
                <legend>Change the approval evidence</legend>
                {(Object.entries(approvalFiles) as [ApprovalFile, string][]).map(([key, label]) => (
                  <label key={key}>
                    <input
                      type="radio"
                      name="approval-file"
                      checked={file === key}
                      onChange={() => setFile(key)}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              <p className="business-next" aria-live="polite">
                <strong>
                  {status('approval') === 'supported'
                    ? 'Exact-version approval is recorded.'
                    : file === 'earlier'
                      ? 'The earlier version does not approve this candidate.'
                      : 'No independent approval for this version is established.'}
                </strong>{' '}
                {status('approval') !== 'supported' &&
                  'Maya still needs an independent review of this version. '}
                Ask the repository owner and the execution observer for a record that ties the
                change to this candidate. A denial and a changed file cannot tell Maya who did it.
                Maya owns the release decision.
              </p>
              <p>
                <a href={noteHref} download="fidusgate-fictional-release-note.txt">
                  Download Maya’s note
                </a>
              </p>
            </section>
          )}
          <a className="primary-button" href="#/release-review">
            {file === 'original'
              ? 'Open the detailed release review'
              : 'Open the original packet in the detailed review'}
          </a>
        </details>
        <p className="business-reference">
          <a href={investigationHref} aria-label="Open the change ticket and source records">
            Open the change ticket
          </a>{' '}
          to compare the forwarded copy with the original.{' '}
          <a href="#/release-review?view=engineering">Take the platform engineer’s role</a> to find
          the missing records.
        </p>
      </section>
    </article>
  );
}
