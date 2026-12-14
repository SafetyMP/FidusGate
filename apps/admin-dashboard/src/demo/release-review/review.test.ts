import { describe, expect, it } from 'vitest';
import { parseEvidence, review } from './review';

const base = 'a'.repeat(40);
const head = 'b'.repeat(40);
const scope = {
  repo: 'demo/dispatch',
  pr: 42,
  base,
  head,
  path: 'policy.cedar',
  request: 'FG-1048',
};
const github = {
  schema: 'fidusgate.github-review.v1',
  pull: {
    number: 42,
    base: { sha: base, repo: { full_name: 'demo/dispatch' } },
    head: { sha: head },
    user: { login: 'assistant' },
  },
  files: [{ filename: 'policy.cedar', status: 'modified', patch: '-old\n+new' }],
  reviews: [{ id: 101, commit_id: head, state: 'APPROVED', user: { login: 'maya' } }],
};
const entry = { ...scope, id: 'audit:8', kind: 'decision', result: 'deny' };
const journal = {
  schema: 'fidusgate.decision-journal.v1',
  producer: 'Runner audit',
  records: [entry],
};
const run = (
  g = github,
  j = journal,
  githubReviewed = true,
  journalReviewed = true,
  executionReviewed = false,
  reviewer = 'maya',
) =>
  review({
    scope,
    github: parseEvidence(JSON.stringify(g), 'github'),
    journal: parseEvidence(JSON.stringify(j), 'journal'),
    githubReviewed,
    journalReviewed,
    executionReviewed,
    reviewer,
  });
const statuses = (r: ReturnType<typeof run>) =>
  Object.fromEntries(r.claims.map((c) => [c.id, c.status]));

describe('offline protected-change review', () => {
  it('records an exact protected diff and approval, but does not infer execution or attribution from a denial', () => {
    expect(statuses(run())).toEqual({
      change: 'supported',
      approval: 'supported',
      request: 'insufficient',
      allow: 'contradicted',
      execution: 'insufficient',
      attribution: 'insufficient',
    });
  });
});

describe('source boundaries', () => {
  it('ignores an approval on an earlier head and a change outside the requested path', () => {
    const stale = {
      ...github,
      files: [{ filename: 'README.md', status: 'modified', patch: '+text' }],
      reviews: [{ ...github.reviews[0], commit_id: base }],
    };
    expect(statuses(run(stale))).toMatchObject({
      change: 'insufficient',
      approval: 'insufficient',
    });
  });
  it('never treats the PR author as an independent reviewer', () => {
    expect(
      statuses(run({ ...github, pull: { ...github.pull, user: { login: 'Maya' } } })).approval,
    ).toBe('insufficient');
  });
  it('does not accept locally supplied data before qualification', () => {
    expect(Object.values(statuses(run(github, journal, false, false, true)))).toEqual(
      Array(6).fill('insufficient'),
    );
  });
  it('does not join a different request, revision, or path', () => {
    const mismatches = [
      { ...entry, request: 'FG-1047' },
      { ...entry, head: 'c'.repeat(40) },
      { ...entry, path: 'notes.md' },
    ];
    for (const record of mismatches)
      expect(statuses(run(github, { ...journal, records: [record] })).allow).toBe('insufficient');
    expect(
      statuses(run({ ...github, pull: { ...github.pull, head: { sha: 'c'.repeat(40) } } })).change,
    ).toBe('insufficient');
  });
  it('does not treat a reported execution as independent evidence', () => {
    const j = {
      ...journal,
      records: [{ ...entry, kind: 'execution', result: 'executed', effect: head }],
    };
    expect(statuses(run(github, j)).execution).toBe('insufficient');
    expect(statuses(run(github, j, true, true, true)).attribution).toBe('supported');
    const wrong = { ...j, records: [{ ...j.records[0], effect: base }] };
    expect(statuses(run(github, wrong, true, true, true)).attribution).toBe('insufficient');
  });
  it('marks opposed execution records unresolved, not a confident attribution finding', () => {
    const j = {
      ...journal,
      records: [
        { ...entry, kind: 'execution', result: 'executed' },
        { ...entry, id: 'audit:9', kind: 'execution', result: 'not-executed' },
      ],
    };
    const r = run(github, j, true, true, true);
    expect(r.claims.find((c) => c.id === 'execution')).toMatchObject({
      status: 'insufficient',
      conflict: true,
    });
    expect(r.claims.find((c) => c.id === 'attribution')?.status).toBe('insufficient');
  });
  it('rejects malformed or ambiguous normalized journal files', () => {
    expect(() => parseEvidence('null', 'journal')).toThrow();
    expect(() =>
      parseEvidence(JSON.stringify({ ...journal, records: [entry, entry] }), 'journal'),
    ).toThrow(/duplicate/i);
    expect(() =>
      parseEvidence(
        JSON.stringify({ ...journal, records: [{ ...entry, effect: head }] }),
        'journal',
      ),
    ).toThrow(/only observed/i);
  });
});

describe('scoped OPA decision logs', () => {
  const opa = {
    labels: { id: 'release-opa' },
    decision_id: 'a6f47d97-41af-49df-ac04-9cd3eaa3da71',
    path: 'release_review/allow',
    input: { release_review: scope },
    result: false,
  };
  it('imports a native scoped OPA decision without requiring a FidusGate gateway', () => {
    const native = parseEvidence(JSON.stringify([opa]), 'journal');
    const r = review({
      scope,
      journal: native,
      githubReviewed: false,
      journalReviewed: true,
      executionReviewed: true,
      reviewer: '',
    });
    expect(r.claims.find((c) => c.id === 'allow')).toMatchObject({
      status: 'contradicted',
      references: [`OPA release-opa / ${opa.decision_id}`],
    });
    expect(r.claims.find((c) => c.id === 'execution')?.status).toBe('insufficient');
  });
  it('rejects input without exact scope, without a boolean decision, or with mixed producers', () => {
    for (const events of [
      [{ ...opa, input: {} }],
      [{ ...opa, result: 'deny' }],
      [opa, { ...opa, labels: { id: 'other' } }],
    ]) {
      expect(() => parseEvidence(JSON.stringify(events), 'journal')).toThrow();
    }
  });
});

it('imports native GitHub bot identities without treating a bot as the independent approver', () => {
  const bot = 'copilot-pull-request-reviewer[bot]';
  const snapshot = {
    ...github,
    pull: { ...github.pull, user: { login: 'dependabot[bot]' } },
    reviews: [{ ...github.reviews[0], user: { login: bot } }],
  };
  expect(statuses(run(snapshot, journal, true, true, false, bot))).toMatchObject({
    change: 'supported',
    approval: 'insufficient',
  });
});

it('flags a denial paired with independent execution even if the exact change was approved', () => {
  const observed = { ...entry, id: 'observer', kind: 'execution', result: 'executed' };
  const j = { ...journal, records: [entry, observed] };
  const check = (records: typeof j.records) => run(github, { ...j, records }, true, true, true);
  const flagged = check(j.records);
  expect(flagged.followUp).toContain('Ask platform security');
  expect(statuses(flagged)).toMatchObject({ approval: 'supported', attribution: 'insufficient' });
  expect(run(github, j).followUp).toBeNull();
  expect(check([entry, { ...observed, request: 'FG-1047' }]).followUp).toBeNull();
  expect(
    check([...j.records, { ...observed, id: 'second', result: 'not-executed' }]).followUp,
  ).toBeNull();
  expect(check([...j.records, { ...entry, id: 'other', result: 'allow' }]).followUp).toBeNull();
});
