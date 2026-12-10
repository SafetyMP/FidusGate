import { parseEvidence, type ReviewInput } from './review';

// Fictional PR and conventional journal reconstruction of the FG-1048 case.
// The original signed demo envelope remains in the technical guide.
const scope = {
  repo: 'harbor-dispatch/scheduling',
  pr: 42,
  base: 'a'.repeat(40),
  head: 'b'.repeat(40),
  path: 'policy.cedar',
  request: 'FG-1048',
};
export const maya: ReviewInput = {
  scope,
  reviewer: '',
  githubReviewed: true,
  journalReviewed: true,
  executionReviewed: false,
  github: parseEvidence(
    JSON.stringify({
      schema: 'fidusgate.github-review.v1',
      pull: {
        number: scope.pr,
        base: { sha: scope.base, repo: { full_name: scope.repo } },
        head: { sha: scope.head },
        user: { login: 'release-engineer' },
      },
      files: [
        {
          filename: scope.path,
          status: 'modified',
          patch: '@@ synthetic example @@\n-# Policy revision 807\n+# Policy revision 808',
        },
      ],
      reviews: [],
    }),
    'github',
  ),
  journal: parseEvidence(
    JSON.stringify({
      schema: 'fidusgate.decision-journal.v1',
      producer: 'Harbor platform archive (fictional)',
      records: [
        { ...scope, id: 'FG-1048/request', kind: 'request', result: 'observed' },
        { ...scope, id: 'FG-1048/decision', kind: 'decision', result: 'deny' },
      ],
    }),
    'journal',
  ),
};
