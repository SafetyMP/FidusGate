import { type FormEvent, useRef, useState } from 'react';
import { RequestDownload } from './EngineeringCase';
import { engineeringRequest, receiptFingerprint } from './engineering';
import { handoffNote } from './handoffNote';
import { maya } from './maya';
import { exportHandoff, parseEvidence, type ReviewInput, review } from './review';
import './release-review.css';

const statusLabel = {
  supported: 'Supported',
  contradicted: 'Contradicted',
  insufficient: 'Insufficient evidence',
} as const;
const formText = (form: FormData, key: string) => String(form.get(key) ?? '').trim();

type Source = 'github' | 'journal';
const revisionFields = ['repo', 'pr', 'base', 'head'] as const;
const scopeFields = [...revisionFields, 'path', 'request', 'reviewer'];
type Stamp = { scope: string; file: File | null; text: string };
type Check = 'githubReviewed' | 'journalReviewed' | 'executionReviewed';

function stamp(form: HTMLFormElement, data: FormData, source: Source): Stamp {
  const fileInput = form.elements.namedItem(`${source}-file`);
  return {
    scope: JSON.stringify(scopeFields.map((key) => formText(data, key))),
    file: fileInput instanceof HTMLInputElement ? (fileInput.files?.item(0) ?? null) : null,
    text: formText(data, source),
  };
}

function matches(checked: Stamp | undefined, current: Stamp) {
  return (
    !!checked &&
    (current.file !== null || current.text !== '') &&
    checked.scope === current.scope &&
    checked.file === current.file &&
    checked.text === current.text
  );
}

async function evidenceText({ text, file }: Stamp, kind: Source) {
  if (!file) return text;
  if (text) throw new Error(`For ${kind}, choose a file or paste JSON, not both.`);
  if (file.size > 1_000_000) throw new Error('Evidence exceeds the 1 MB local file limit.');
  return file.text();
}

export function ReleaseReview({
  caseHref,
  technicalHref,
}: {
  caseHref: string;
  technicalHref: string;
}) {
  const [result, setResult] = useState<{
    input: ReviewInput;
    synthetic: boolean;
    receiptSha256?: string;
  } | null>({
    input: maya,
    synthetic: true,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [qualification, setQualification] = useState<Partial<Record<Check, Stamp>>>({});
  const [message, setMessage] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const noteField = useRef<HTMLTextAreaElement>(null);
  const findings = useRef<HTMLHeadingElement>(null);
  const report = result && review(result.input);
  const handoff = result && exportHandoff(result.input, result.synthetic);
  const note = handoff ? handoffNote(handoff) : '';

  function clearResult() {
    if (result && !result.synthetic) setResult(null);
    setError('');
    setMessage('');
    setCopyStatus('');
  }

  function edited(event: FormEvent<HTMLFormElement>) {
    const control = event.target;
    if (!(control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement)) return;
    const name = control.name;
    clearResult();
    if (
      control instanceof HTMLInputElement &&
      (name === 'githubReviewed' || name === 'journalReviewed' || name === 'executionReviewed')
    ) {
      const current = stamp(
        event.currentTarget,
        new FormData(event.currentTarget),
        name === 'githubReviewed' ? 'github' : 'journal',
      );
      setQualification((previous) => ({
        ...previous,
        ...(name === 'journalReviewed' && !control.checked ? { executionReviewed: undefined } : {}),
        [name]: control.checked && (current.file || current.text) ? current : undefined,
      }));
    } else if (scopeFields.some((key) => key === name)) {
      setQualification({});
    } else if (name === 'github' || name === 'github-file') {
      setQualification((previous) => ({ ...previous, githubReviewed: undefined }));
    } else if (name === 'journal' || name === 'journal-file') {
      setQualification((previous) => ({
        ...previous,
        journalReviewed: undefined,
        executionReviewed: undefined,
      }));
    }
  }

  async function fillScope(form: HTMLFormElement | null) {
    if (!form) return;
    clearResult();
    setBusy(true);
    try {
      const data = new FormData(form);
      const raw = await evidenceText(stamp(form, data, 'github'), 'github');
      if (!raw) throw new Error('Choose or paste a GitHub snapshot first.');
      const { scope } = parseEvidence(raw, 'github');
      for (const name of revisionFields) {
        const field = form.elements.namedItem(name);
        if (field instanceof HTMLInputElement) field.value = String(scope[name]);
      }
      setQualification({});
      setMessage('Scope filled. Confirm the revision, protected path, and request reference.');
    } catch (failure) {
      setError(
        failure instanceof SyntaxError
          ? 'Evidence is not valid JSON.'
          : failure instanceof Error
            ? failure.message
            : 'Could not read the local evidence.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function copyNote() {
    try {
      await navigator.clipboard.writeText(note);
      setCopyStatus('Handoff copied.');
    } catch {
      noteField.current?.focus();
      noteField.current?.select();
      setCopyStatus('Clipboard unavailable. Copy the selected handoff text.');
    }
  }

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const githubStamp = stamp(element, form, 'github');
    const journalStamp = stamp(element, form, 'journal');
    const journalQualified = matches(qualification.journalReviewed, journalStamp);
    setCopyStatus('');
    setMessage('');
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const receiptInput = element.elements.namedItem('receipt-file');
      const receipt = receiptInput instanceof HTMLInputElement ? receiptInput.files?.item(0) : null;
      const [github, journal, receiptSha256] = await Promise.all([
        evidenceText(githubStamp, 'github'),
        evidenceText(journalStamp, 'journal'),
        receipt ? receiptFingerprint(receipt) : undefined,
      ]);
      if (!github && !journal && !receiptSha256)
        throw new Error('Supply at least one evidence source.');
      const input: ReviewInput = {
        scope: {
          repo: formText(form, 'repo'),
          pr: Number(formText(form, 'pr')),
          base: formText(form, 'base'),
          head: formText(form, 'head'),
          path: formText(form, 'path'),
          request: formText(form, 'request'),
        },
        reviewer: formText(form, 'reviewer'),
        github: github ? parseEvidence(github, 'github') : undefined,
        journal: journal ? parseEvidence(journal, 'journal') : undefined,
        githubReviewed: matches(qualification.githubReviewed, githubStamp),
        journalReviewed: journalQualified,
        executionReviewed:
          journalQualified && matches(qualification.executionReviewed, journalStamp),
      };
      review(input);
      setResult({ input, synthetic: false, receiptSha256 });
    } catch (failure) {
      setError(
        failure instanceof SyntaxError
          ? 'Evidence is not valid JSON.'
          : failure instanceof Error
            ? failure.message
            : 'Could not read the local evidence.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="study-body release-review" aria-labelledby="protected-review-title">
      <header data-case-opening="fidus">
        <p className="study-kicker">Release review · Read-only pilot</p>
        <h1 id="protected-review-title">Review a protected change</h1>
        {result?.synthetic ? (
          <>
            <p>
              In this fictional case, Maya wants to stop duplicate crew visits at Harbor Dispatch.
              The scheduling fix also changes the coding assistant’s permissions file. As release
              lead, can she clear this version or does she need more evidence?
            </p>
            <button
              type="button"
              className="primary-button"
              onClick={() => findings.current?.focus()}
            >
              Check the evidence for this version
            </button>
          </>
        ) : (
          <p>
            Separate the recorded request and decision from approval, execution, and the change in
            the repository. The release owner makes the call.
          </p>
        )}
        <p>
          <a href="#/release-review?view=engineering">What can a gateway receipt establish?</a>
        </p>
      </header>
      <details className="review-import">
        <summary>Review your own change</summary>
        <p>
          Load a GitHub snapshot, receipt, scoped OPA log or conventional decision journal. Files
          stay in this tab. The browser does not authenticate the imports. Only qualify sources you
          verified independently.
        </p>
        <form onSubmit={run} onChange={edited}>
          <fieldset disabled={busy}>
            <legend>Exact change scope</legend>
            <label>
              GitHub JSON file
              <input type="file" name="github-file" accept=".json,application/json" />
            </label>
            <label>
              Or paste GitHub JSON
              <textarea name="github" rows={3} />
            </label>
            <button
              type="button"
              className="secondary-button"
              onClick={(event) => void fillScope(event.currentTarget.form)}
            >
              Fill scope from GitHub snapshot
            </button>
            <p>
              Or enter the scope manually. Confirm the protected path and request before assessment.
            </p>
            <div className="review-fields">
              <label>
                Repository (owner/name)
                <input name="repo" required placeholder="owner/repository" />
              </label>
              <label>
                Pull request number
                <input name="pr" type="number" min="1" step="1" required />
              </label>
              <label>
                Base commit SHA
                <input name="base" required />
              </label>
              <label>
                Candidate commit SHA
                <input name="head" required />
              </label>
              <label>
                Protected file path
                <input name="path" required placeholder="policy.cedar" />
              </label>
              <label>
                Exact request reference
                <input name="request" required />
              </label>
              <label>
                Authorized independent reviewer login (optional)
                <input name="reviewer" />
              </label>
            </div>
            <label className="review-check">
              <input
                type="checkbox"
                name="githubReviewed"
                checked={!!qualification.githubReviewed}
                readOnly
              />
              I checked the GitHub snapshot and the reviewer’s independence and authority, where
              applicable.
            </label>
            <label>
              Gateway receipt JSON file (optional)
              <input type="file" name="receipt-file" accept=".json,application/json" />
            </label>
            <p>
              A receipt gives engineering a file to locate. Only its SHA-256 goes into the
              engineering request. No signature or issuer is checked here. A receipt alone leaves
              all six claims unresolved.
            </p>
            <label>
              Journal JSON file
              <input type="file" name="journal-file" accept=".json,application/json" />
            </label>
            <label>
              Or paste journal JSON
              <textarea name="journal" rows={3} />
            </label>
            <label className="review-check">
              <input
                type="checkbox"
                name="journalReviewed"
                checked={!!qualification.journalReviewed}
                readOnly
              />
              I checked who produced the journal and that the record references and scope are
              authentic.
            </label>
            <label className="review-check">
              <input
                type="checkbox"
                name="executionReviewed"
                checked={!!qualification.executionReviewed}
                disabled={!qualification.journalReviewed}
                readOnly
              />
              I separately checked that any execution/effect assertions came from an independent
              observer, not the agent’s self-report.
            </label>
            <button className="primary-button" type="submit">
              {busy ? 'Reading local evidence…' : 'Assess local evidence'}
            </button>
            {error && <p role="alert">{error}</p>}
            {message && <p role="status">{message}</p>}
          </fieldset>
        </form>
      </details>
      <div className="review-actions">
        <button
          className="secondary-button"
          type="button"
          disabled={busy}
          onClick={() => {
            setError('');
            setResult({ input: maya, synthetic: true });
            setCopyStatus('');
          }}
        >
          Load Maya’s example
        </button>
      </div>
      {report && result && handoff && (
        <section aria-labelledby="review-findings">
          <div className="review-result-head">
            <div>
              <p className="study-kicker">
                {result.synthetic
                  ? 'Fictional case · Synthetic records'
                  : 'Local import · Operator-qualified evidence only'}
              </p>
              <h2 id="review-findings" ref={findings} tabIndex={-1}>
                Evidence for this revision
              </h2>
            </div>
            <a
              className="secondary-button"
              download="fidusgate-release-handoff.json"
              href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(handoff, null, 2))}`}
            >
              Download review handoff
            </a>
          </div>
          {result.synthetic && (
            <p>
              Maya has a recorded denial and a changed policy file. The records don’t establish who
              made the change. <a href={caseHref}>Why this release is on hold</a> ·{' '}
              <a href={technicalHref}>Inspect the original demo receipt</a>
            </p>
          )}
          {!result.synthetic && (
            <section className="engineering-local" aria-labelledby="engineering-local-title">
              <h3 id="engineering-local-title">Follow up with engineering</h3>
              {report.followUp && (
                <p>
                  <strong>Decision and execution disagree.</strong> {report.followUp}
                </p>
              )}
              {result.receiptSha256 && (
                <p>
                  Unverified receipt · File SHA-256 <code>{result.receiptSha256}</code>. Ask the
                  issuer to establish a link to this request. The receipt contributed no evidence to
                  the findings.
                </p>
              )}
              <p>
                The download includes the requested scope and unresolved questions. Keep it private.
              </p>
              <RequestDownload request={engineeringRequest(handoff, result.receiptSha256)} />
            </section>
          )}
          <section aria-labelledby="review-note-title">
            <h3 id="review-note-title">Handoff for the release team</h3>
            <label className="review-note-field">
              Handoff note
              <textarea ref={noteField} rows={8} readOnly value={note} />
            </label>
            <button type="button" className="primary-button" onClick={() => void copyNote()}>
              Copy handoff note
            </button>
            {copyStatus && <p role="status">{copyStatus}</p>}
          </section>
          <dl className="review-scope">
            <div>
              <dt>Repository / PR</dt>
              <dd>
                {result.input.scope.repo} #{result.input.scope.pr}
              </dd>
            </div>
            <div>
              <dt>Protected path / request</dt>
              <dd>
                {result.input.scope.path} / {result.input.scope.request}
              </dd>
            </div>
            <div>
              <dt>Base revision</dt>
              <dd>{result.input.scope.base}</dd>
            </div>
            <div>
              <dt>Candidate revision</dt>
              <dd>{result.input.scope.head}</dd>
            </div>
          </dl>
          <p>
            GitHub snapshot: {report.notes.github}. Journal: {report.notes.journal}. In scope:{' '}
            {report.notes.journalMatching}; out of scope: {report.notes.journalIgnored}. Independent
            execution evidence qualified: {report.notes.executionReviewed ? 'yes' : 'no'}.
          </p>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: This horizontally scrollable table needs keyboard access. */}
          <section className="review-table-wrap" aria-label="Claim findings" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Claim</th>
                  <th scope="col">Finding</th>
                  <th scope="col">Sources and next step</th>
                </tr>
              </thead>
              <tbody>
                {report.claims.map((c) => (
                  <tr key={c.id}>
                    <th scope="row">{c.title}</th>
                    <td>
                      <strong className={`review-${c.status}`}>{statusLabel[c.status]}</strong>
                      {c.conflict && <div>Conflicting records</div>}
                    </td>
                    <td>
                      {c.references.length > 0 && (
                        <ul>
                          {c.references.map((ref) => (
                            <li key={ref}>
                              <code>{ref}</code>
                            </li>
                          ))}
                        </ul>
                      )}
                      {c.status === 'insufficient' && c.next}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {report.diff && (
            <details>
              <summary>Inspect the imported diff ({report.diff.status})</summary>
              {report.diff.patch ? (
                <pre>{report.diff.patch}</pre>
              ) : (
                <p>The snapshot supplies file metadata but no patch text.</p>
              )}
            </details>
          )}
          <p className="study-scope">
            This handoff does not verify signatures, issuer authority, completeness, policy bytes or
            release readiness. A missing record is not proof that nothing happened.
          </p>
        </section>
      )}
    </section>
  );
}
