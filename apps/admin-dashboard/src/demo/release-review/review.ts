import { discrepancy, releaseRules, releaseStatus } from './rules.generated';

type RecordObject = Record<string, unknown>;
export type Scope = {
  repo: string;
  pr: number;
  base: string;
  head: string;
  path: string;
  request: string;
};
const OID = /^[a-f0-9]{40}$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const SOURCE_LOGIN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}(?:\[bot\])?$/;
const REF = /^[A-Za-z0-9][A-Za-z0-9:._/-]{0,159}$/;
const LABEL = /^[^\p{C}\p{Zl}\p{Zp}]{1,120}$/u;
const validPath = (v: string) =>
  /^[^\p{C}\p{Zl}\p{Zp}]{1,250}$/u.test(v) &&
  v.split('/').every((p) => p !== '' && p !== '.' && p !== '..');

export function validateScope(s: Scope): void {
  if (
    !REPO.test(s.repo) ||
    !Number.isSafeInteger(s.pr) ||
    s.pr < 1 ||
    !OID.test(s.base) ||
    !OID.test(s.head) ||
    s.base === s.head ||
    !validPath(s.path) ||
    !REF.test(s.request)
  ) {
    throw new Error(
      'Enter a repository, PR, two different full commit SHAs, protected path, and request reference.',
    );
  }
}
function object(v: unknown): RecordObject {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Expected a JSON object.');
  return v as RecordObject;
}
function array(v: unknown): unknown[] {
  if (!Array.isArray(v) || v.length > 3000)
    throw new Error('Expected a bounded list of source records.');
  return v;
}
function text(v: unknown, field: string, pattern: RegExp): string {
  if (typeof v !== 'string' || !pattern.test(v)) throw new Error(`Invalid ${field}.`);
  return v;
}
function id(v: unknown): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1)
    throw new Error('Invalid numeric reference.');
  return v;
}
function path(v: unknown) {
  if (typeof v !== 'string' || !validPath(v)) throw new Error('Invalid protected path.');
  return v;
}

function githubEvidence(o: RecordObject) {
  const pr = object(o.pull);
  const base = object(pr.base);
  return {
    scope: {
      repo: text(object(base.repo).full_name, 'repository', REPO),
      pr: id(pr.number),
      base: text(base.sha, 'base SHA', OID),
      head: text(object(pr.head).sha, 'head SHA', OID),
    },
    author: text(object(pr.user).login, 'PR author', SOURCE_LOGIN),
    files: array(o.files).map((v) => {
      const f = object(v);
      return {
        filename: path(f.filename),
        previous: f.previous_filename === undefined ? undefined : path(f.previous_filename),
        status: text(
          f.status,
          'file status',
          /^(added|removed|modified|renamed|copied|changed|unchanged)$/,
        ),
        patch: typeof f.patch === 'string' ? f.patch : null,
      };
    }),
    reviews: array(o.reviews).map((v) => {
      const r = object(v);
      return {
        ref: id(r.id),
        commit: r.commit_id == null ? null : text(r.commit_id, 'review SHA', OID),
        state: text(
          r.state,
          'review state',
          /^(APPROVED|CHANGES_REQUESTED|COMMENTED|DISMISSED|PENDING)$/,
        ),
        reviewer: r.user === null ? null : text(object(r.user).login, 'reviewer', SOURCE_LOGIN),
      };
    }),
  };
}

function journalEvidence(o: RecordObject) {
  const records = array(o.records).map((v) => {
    const r = object(v);
    const scope: Scope = {
      repo: text(r.repo, 'repository', REPO),
      pr: id(r.pr),
      base: text(r.base, 'base SHA', OID),
      head: text(r.head, 'head SHA', OID),
      path: path(r.path),
      request: text(r.request, 'request reference', REF),
    };
    validateScope(scope);
    const kind = text(r.kind, 'record kind', /^(request|decision|execution)$/);
    const result = text(
      r.result,
      'record result',
      kind === 'request'
        ? /^observed$/
        : kind === 'decision'
          ? /^(allow|deny)$/
          : /^(executed|not-executed)$/,
    );
    const effect = r.effect === undefined ? undefined : text(r.effect, 'effect SHA', OID);
    if (effect && (kind !== 'execution' || result !== 'executed'))
      throw new Error('Only observed execution can reference an effect SHA.');
    return { scope, ref: text(r.id, 'journal record reference', REF), kind, result, effect };
  });
  if (new Set(records.map((r) => r.ref)).size !== records.length)
    throw new Error('Duplicate journal record references.');
  return { producer: text(o.producer, 'producer label', LABEL), records };
}

// OPA's native decision-log batch. Only the explicit, scoped boolean decision is imported.
function opaEvidence(events: unknown[]) {
  let producer: string | undefined;
  const records = array(events).map((event) => {
    const row = object(event);
    if (row.path !== 'release_review/allow' || typeof row.result !== 'boolean') {
      throw new Error('Expected an OPA release_review/allow boolean decision.');
    }
    const current = text(object(row.labels).id, 'OPA instance ID', LABEL);
    if (producer !== undefined && producer !== current)
      throw new Error('Use one OPA instance per import.');
    producer = current;
    const scope = object(object(row.input).release_review);
    return {
      ...scope,
      id: row.decision_id,
      kind: 'decision',
      result: row.result ? 'allow' : 'deny',
    };
  });
  if (producer === undefined) throw new Error('OPA decision log is empty.');
  return journalEvidence({ producer: `OPA ${producer}`, records });
}

export function parseEvidence(raw: string, kind: 'github'): ReturnType<typeof githubEvidence>;
export function parseEvidence(raw: string, kind: 'journal'): ReturnType<typeof journalEvidence>;
export function parseEvidence(raw: string, kind: 'github' | 'journal') {
  if (raw.length > 1_000_000) throw new Error('Evidence exceeds the local import limit.');
  const parsed: unknown = JSON.parse(raw);
  if (kind === 'journal' && Array.isArray(parsed)) return opaEvidence(parsed);
  const o = object(parsed);
  if (
    o.schema !==
    (kind === 'github' ? 'fidusgate.github-review.v1' : 'fidusgate.decision-journal.v1')
  )
    throw new Error('This evidence file uses the wrong schema or version.');
  return kind === 'github' ? githubEvidence(o) : journalEvidence(o);
}

type ClaimId = keyof typeof releaseRules;
type Fact =
  | (typeof releaseRules)[ClaimId]['positive'][number]
  | NonNullable<(typeof releaseRules)[ClaimId]['negative']>;
const descriptions = {
  change: [
    'Protected path changed',
    'Repository owner: supply the protected-path diff for this candidate.',
  ],
  approval: [
    'Independent approval is recorded for this revision',
    'Release owner: confirm an authorized, independent review of this exact revision.',
  ],
  request: [
    'The scoped request was recorded',
    'Evidence owner: supply the matching request record.',
  ],
  allow: [
    'The recorded decision allowed the request',
    'Policy owner: reconcile or supply the matching decision record.',
  ],
  execution: [
    'The request was observed executing',
    'Execution observer: provide or reconcile independent execution evidence.',
  ],
  attribution: [
    'The request produced this protected change',
    'Repository and execution owners: provide or reconcile a trusted link from the exact request to this candidate and path.',
  ],
} as const;
const keys = Object.keys(releaseRules) as ClaimId[];
const gitMatches = (a: Omit<Scope, 'path' | 'request'>, s: Scope) =>
  a.repo.toLowerCase() === s.repo.toLowerCase() &&
  a.pr === s.pr &&
  a.base === s.base &&
  a.head === s.head;

export type ReviewInput = {
  scope: Scope;
  github?: ReturnType<typeof githubEvidence>;
  journal?: ReturnType<typeof journalEvidence>;
  githubReviewed: boolean;
  journalReviewed: boolean;
  executionReviewed: boolean;
  reviewer: string;
};

export function review({
  scope,
  github,
  journal,
  githubReviewed,
  journalReviewed,
  executionReviewed,
  reviewer,
}: ReviewInput) {
  validateScope(scope);
  const refs = new Map<Fact, Set<string>>();
  function fact(name: Fact, ref: string) {
    const existing = refs.get(name) ?? new Set<string>();
    existing.add(ref);
    refs.set(name, existing);
  }
  const gitMatched = github !== undefined && gitMatches(github.scope, scope);
  const diff = gitMatched
    ? github.files.find(
        (f) =>
          f.status !== 'unchanged' &&
          (f.filename === scope.path || (f.status === 'renamed' && f.previous === scope.path)),
      )
    : undefined;
  if (gitMatched && githubReviewed) {
    if (diff) fact('diff', `${scope.repo}#${scope.pr} ${scope.head}:${scope.path}`);
    const account = reviewer.toLowerCase();
    const related = github.reviews.filter(
      (r) =>
        LOGIN.test(account) &&
        r.commit === scope.head &&
        r.reviewer?.toLowerCase() === account &&
        github.author.toLowerCase() !== account,
    );
    // A snapshot with conflicting states does not establish a current approval.
    if (!related.some((r) => r.state === 'DISMISSED' || r.state === 'CHANGES_REQUESTED')) {
      for (const r of related.filter((r) => r.state === 'APPROVED'))
        fact('approval', `${scope.repo}#${scope.pr} review ${r.ref}`);
    }
  }
  const matching =
    journal?.records.filter(
      (r) =>
        gitMatches(r.scope, scope) &&
        r.scope.path === scope.path &&
        r.scope.request === scope.request,
    ) ?? [];
  if (journalReviewed && journal) {
    for (const r of matching) {
      const ref = `${journal.producer} / ${r.ref}`;
      if (r.kind === 'request') fact('request', ref);
      if (r.kind === 'decision') fact(r.result === 'allow' ? 'allowed' : 'denied', ref);
      if (r.kind === 'execution' && executionReviewed) {
        fact(r.result === 'executed' ? 'executed' : 'notExecuted', ref);
        if (r.result === 'executed' && r.effect === scope.head) fact('linkedEffect', ref);
      }
    }
  }
  if (!refs.has('notExecuted')) {
    for (const ref of refs.get('executed') ?? []) fact('unopposedExecution', ref);
  }
  const claims = keys.map((id) => {
    const rule = releaseRules[id];
    const positive = rule.positive.every((f) => refs.has(f));
    const negative = rule.negative !== null && refs.has(rule.negative);
    const references = [
      ...new Set([
        ...rule.positive.flatMap((f) => [...(refs.get(f) ?? [])]),
        ...(rule.negative === null ? [] : (refs.get(rule.negative) ?? [])),
      ]),
    ].sort();
    const [title, next] = descriptions[id];
    return {
      id,
      title,
      status: releaseStatus[positive ? 1 : 0][negative ? 1 : 0],
      conflict: positive && negative,
      references,
      next,
    };
  });
  const decision = claims.find((c) => c.id === 'allow');
  const execution = claims.find((c) => c.id === 'execution');
  const followUp =
    decision && execution && discrepancy[decision.status][execution.status]
      ? 'Ask platform security to reconcile the recorded denial with independent evidence that the request ran. Check both sources before drawing conclusions about cause or identity.'
      : null;
  return {
    claims,
    followUp,
    diff,
    notes: {
      github: !github
        ? 'not supplied'
        : !gitMatched
          ? 'out of scope'
          : githubReviewed
            ? 'operator qualified'
            : 'unqualified',
      journal: !journal ? 'not supplied' : journalReviewed ? 'operator qualified' : 'unqualified',
      journalMatching: matching.length,
      journalIgnored: (journal?.records.length ?? 0) - matching.length,
      executionReviewed: Boolean(journal && journalReviewed && executionReviewed),
    },
  };
}

export function exportHandoff(input: ReviewInput, synthetic: boolean) {
  const report = review(input);
  return {
    schema: 'fidusgate.release-handoff.v1',
    rules: 'protected-change.v1',
    mode: synthetic ? 'synthetic' : 'local-import',
    scope: input.scope,
    approvalReviewer: input.reviewer || null,
    sourceChecks: report.notes,
    claims: report.claims,
    ...(report.followUp ? { followUp: report.followUp } : {}),
    releaseDecision: 'not made by FidusGate',
  };
}
