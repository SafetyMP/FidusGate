import type { exportHandoff } from './review';

type Handoff = ReturnType<typeof exportHandoff>;
type Claim = Handoff['claims'][number];

function wording({ id, status }: Claim): string {
  switch (id) {
    case 'change':
      return status === 'supported'
        ? 'The repository snapshot shows a change to the protected file.'
        : 'The records do not establish a change to the protected file.';
    case 'approval':
      return status === 'supported'
        ? 'An independent approval is recorded for this version.'
        : 'The records do not establish independent approval for this version.';
    case 'request':
      return status === 'supported'
        ? 'The records include the matching request.'
        : 'The records do not establish that the scoped request was recorded.';
    case 'allow':
      return status === 'supported'
        ? 'The decision record shows an allow.'
        : status === 'contradicted'
          ? 'The decision record shows a denial.'
          : 'The records do not establish the policy decision.';
    case 'execution':
      return status === 'supported'
        ? 'An independent record reports that the request ran.'
        : status === 'contradicted'
          ? 'An independent record reports that the request did not run.'
          : 'The records do not establish whether the request ran.';
    case 'attribution':
      return status === 'supported'
        ? 'The records link the request to the exact file change.'
        : 'The records do not establish that the request caused the file change.';
  }
}

export function handoffNote({ scope, claims, mode, followUp }: Handoff): string {
  const find = (id: Claim['id']) => claims.find((claim) => claim.id === id);
  const decision = find('allow');
  const execution = find('execution');
  const approval = find('approval');
  const attribution = find('attribution');
  const change = find('change');
  const request = find('request');
  const line = (claim: Claim | undefined) =>
    claim ? `${wording(claim)}${claim.conflict ? ' The applicable records conflict.' : ''}` : '';
  const refs = [...new Set(claims.flatMap((claim) => claim.references))];
  const next = [approval, decision, attribution, change, request, execution].find(
    (claim) => claim?.status === 'insufficient',
  );
  return [
    mode === 'synthetic'
      ? 'Protected-change handoff (fictional example)'
      : 'Protected-change handoff',
    `${scope.repo} #${scope.pr} · ${scope.path} · Request ${scope.request}`,
    `Candidate: ${scope.head} · Base: ${scope.base}`,
    '',
    [change, request, decision].map(line).filter(Boolean).join(' '),
    [approval, execution, attribution].map(line).filter(Boolean).join(' '),
    ...(followUp ? [followUp] : []),
    ...(next ? [`Next: ${next.next}`] : []),
    ...(refs.length ? [`Records: ${refs.join('; ')}`] : []),
    '',
    'Release decision: the release owner records it separately. This note is not a release approval.',
  ].join('\n');
}
