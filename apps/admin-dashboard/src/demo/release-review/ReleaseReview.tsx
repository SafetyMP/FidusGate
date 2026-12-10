import { type FormEvent, useState } from 'react';
import { maya } from './maya';
import { exportHandoff, parseEvidence, type ReviewInput, review } from './review';
import './release-review.css';

const statusLabel = {
  supported: 'Supported',
  contradicted: 'Contradicted',
  insufficient: 'Insufficient evidence',
} as const;
const formText = (form: FormData, key: string) => String(form.get(key) ?? '').trim();

async function evidenceText(form: FormData, kind: 'github' | 'journal') {
  const pasted = formText(form, kind);
  const file = form.get(`${kind}-file`);
  if (!(file instanceof File) || !file.name) return pasted;
  if (pasted) throw new Error(`For ${kind}, choose a file or paste JSON, not both.`);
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
  const [result, setResult] = useState<{ input: ReviewInput; synthetic: boolean } | null>({
    input: maya,
    synthetic: true,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const report = result && review(result.input);

  async function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const [github, journal] = await Promise.all([
        evidenceText(form, 'github'),
        evidenceText(form, 'journal'),
      ]);
      if (!github && !journal) throw new Error('Supply at least one evidence source.');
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
        githubReviewed: form.has('githubReviewed'),
        journalReviewed: form.has('journalReviewed'),
        executionReviewed: form.has('executionReviewed'),
      };
      review(input);
      setResult({ input, synthetic: false });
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
      <header>
        <p className="study-kicker">Release review · Read-only pilot</p>
        <h1 id="protected-review-title">Review a protected change</h1>
        <p>
          Separate the recorded request and decision from approval, execution, and the change in the
          repository. The release owner makes the call.
        </p>
      </header>
      <details className="review-import">
        <summary>Review your own change</summary>
        <p>
          Load a GitHub snapshot and/or a scoped OPA log or conventional decision journal. Files
          stay in this tab. The browser does not authenticate the imports. Only qualify sources you
          verified independently.
        </p>
        <form
          onSubmit={run}
          onChange={() => {
            if (result && !result.synthetic) setResult(null);
            setError('');
          }}
        >
          <fieldset disabled={busy}>
            <legend>Exact change scope</legend>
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
            <label>
              GitHub JSON file
              <input type="file" name="github-file" accept=".json,application/json" />
            </label>
            <label>
              Or paste GitHub JSON
              <textarea name="github" rows={3} />
            </label>
            <label className="review-check">
              <input type="checkbox" name="githubReviewed" />I checked the GitHub snapshot and the
              reviewer’s independence and authority, where applicable.
            </label>
            <label>
              Journal JSON file
              <input type="file" name="journal-file" accept=".json,application/json" />
            </label>
            <label>
              Or paste journal JSON
              <textarea name="journal" rows={3} />
            </label>
            <label className="review-check">
              <input type="checkbox" name="journalReviewed" />I checked who produced the journal and
              that the record references and scope are authentic.
            </label>
            <label className="review-check">
              <input type="checkbox" name="executionReviewed" />I separately checked that any
              execution/effect assertions came from an independent observer, not the agent’s
              self-report.
            </label>
            <button className="primary-button" type="submit">
              {busy ? 'Reading local evidence…' : 'Assess local evidence'}
            </button>
            {error && <p role="alert">{error}</p>}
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
          }}
        >
          Load Maya’s example
        </button>
      </div>
      {report && result && (
        <section aria-labelledby="review-findings">
          <div className="review-result-head">
            <div>
              <p className="study-kicker">
                {result.synthetic
                  ? 'Fictional case · Synthetic records'
                  : 'Local import · Operator-qualified evidence only'}
              </p>
              <h2 id="review-findings">Evidence for this revision</h2>
            </div>
            <a
              className="primary-button"
              download="fidusgate-release-handoff.json"
              href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(exportHandoff(result.input, result.synthetic), null, 2))}`}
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
