import { maya } from './maya';
import { review } from './review';
import './business-case.css';

export const caseTitle = 'Can we ship the scheduling fix?';

export function BusinessCase({ investigationHref }: { investigationHref: string }) {
  const { claims } = review(maya);
  const status = (id: (typeof claims)[number]['id']) =>
    claims.find((claim) => claim.id === id)?.status;

  return (
    <article className="business-case">
      <header className="study-intro">
        <p className="study-kicker">Harbor Dispatch · Fictional example</p>
        <h1>{caseTitle}</h1>
        <p>
          Some appointments appear twice, and dispatchers are still calling crews to make sure they
          don’t make a second visit. The fix is ready, but Maya, the release lead, has one question
          to settle before it goes out.
        </p>
      </header>
      <section className="study-body business-decision" aria-labelledby="case-decision">
        <h2 id="case-decision">Can Maya account for the permissions file change?</h2>
        <p>
          A coding assistant asked to edit the file that controls what it can do. A forwarded ticket
          says the request was allowed. Before Maya clears this issue, she checks the original
          decision and the file history separately.
        </p>
        <details className="business-findings">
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
          {status('approval') !== 'supported' && (
            <p className="business-next">
              <strong>Maya’s next step:</strong> Ask the repository owner who made the change and
              who approved this version. Maya leaves the issue open until she gets an answer. The
              release decision is still hers.
            </p>
          )}
          <a className="primary-button" href="#/release-review">
            Open the detailed release review
          </a>
        </details>
        <p className="business-reference">
          <a href={investigationHref} aria-label="Open the change ticket and source records">
            Open the change ticket
          </a>{' '}
          to compare the forwarded copy with the original.
        </p>
      </section>
    </article>
  );
}
