import { useEffect, useState } from 'react';
import { API_BASE, type AuthRole, buildAuthHeaders } from '../lib/api';
import type { ConnectedView } from './ConnectedShell';

interface Props {
  token: string | null;
  role: AuthRole;
  onExpired: () => void;
  onNavigate: (view: ConnectedView) => void;
  refresh: number;
}

type ReadState =
  { status: 'loading' | 'unavailable' | 'restricted' } | { status: 'loaded'; data: unknown };

function useGatewayRead(
  path: '/status/agent-readiness' | '/quarantine',
  enabled: boolean,
  { token, onExpired }: Props,
) {
  const [state, setState] = useState<ReadState>({ status: 'loading' });
  useEffect(() => {
    if (!enabled || !token) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const response = await fetch(API_BASE + path, {
          headers: buildAuthHeaders(token),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
          cache: 'no-store',
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          onExpired();
          return;
        }
        if (response.ok) {
          const data: unknown = await response.json();
          if (!controller.signal.aborted) setState({ status: 'loaded', data });
        } else {
          setState({ status: response.status === 403 ? 'restricted' : 'unavailable' });
        }
      } catch {
        if (!controller.signal.aborted) setState({ status: 'unavailable' });
      }
      if (!controller.signal.aborted) timer = setTimeout(read, 4000);
    }
    setState({ status: 'loading' });
    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [enabled, path, token, onExpired]);
  return state;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function gateState(value: unknown) {
  return value === true ? 'Passing' : value === false ? 'Review needed' : 'Unknown';
}

function ReadNotice({ status }: { status: ReadState['status'] }) {
  return (
    <p role="status">
      {status === 'loading'
        ? 'Checking with gateway…'
        : status === 'restricted'
          ? 'This read is restricted.'
          : 'Gateway data unavailable. Use Refresh to retry.'}
    </p>
  );
}

function Gates(props: Props) {
  const state = useGatewayRead('/status/agent-readiness', true, props);
  if (state.status !== 'loaded') return <ReadNotice status={state.status} />;
  const data = record(state.data);
  const gates = record(data.gates);
  const requirements = record(gates.plm);
  const pipeline = record(gates.devops);
  const budget = record(gates.ibp);
  const requirement =
    typeof requirements.active_requirement_id === 'string' &&
    requirements.active_requirement_id.trim();
  const tokens = budget.budget_remaining_tokens;
  const tokensValid = typeof tokens === 'number' && Number.isSafeInteger(tokens) && tokens >= 0;
  const summary = [
    {
      name: 'Requirement and tests',
      passing: requirements.passing,
      fields: [
        ['Active requirement', requirement || 'No requirement reported'],
        ['Tests associated', gateState(requirements.associated_tests_written)],
        [
          'API drift',
          requirements.has_api_drift === false
            ? 'None reported'
            : requirements.has_api_drift === true
              ? gateState(requirements.drift_verified)
              : 'Unknown',
        ],
        ['Feedback aligned', gateState(requirements.feedback_aligned)],
      ],
    },
    {
      name: 'Delivery checks',
      passing: pipeline.passing,
      fields: [
        ['Pipeline', gateState(pipeline.pipeline_verified)],
        ['Security audit', gateState(pipeline.security_audited)],
        ['Drift check', gateState(pipeline.ham_checked)],
      ],
    },
    {
      name: 'Planning and budget',
      passing: budget.passing,
      fields: [
        [
          'Synthesis',
          budget.synthesis_required === false
            ? 'Recorded'
            : budget.synthesis_required === true
              ? 'Required'
              : 'Unknown',
        ],
        ['Tokens remaining', tokensValid ? tokens.toLocaleString() : 'Unknown'],
      ],
    },
  ];
  const breaker = data.circuit_breaker_active;
  const allPassing = summary.every((group) => group.passing === true);
  // The gateway's suggested next action can omit an open security or budget gate.
  // Report the explicit facts instead. A commit flag is never an authorization.
  const commit =
    data.ready_to_commit === false || summary.some((group) => group.passing === false)
      ? 'Review needed'
      : data.ready_to_commit === true &&
          allPassing &&
          requirement &&
          requirements.associated_tests_written === true &&
          requirements.feedback_aligned === true &&
          (requirements.has_api_drift === false ||
            (requirements.has_api_drift === true && requirements.drift_verified === true)) &&
          pipeline.pipeline_verified === true &&
          pipeline.security_audited === true &&
          pipeline.ham_checked === true &&
          budget.synthesis_required === false &&
          tokensValid
        ? 'Passing'
        : 'Unknown';
  return (
    <>
      <div className="cc-readiness-status" role="status">
        <strong>Commit prerequisites · {commit}</strong>
        <span>
          Sandbox circuit breaker ·{' '}
          {breaker === true ? 'Active' : breaker === false ? 'Inactive' : 'Unknown'}
        </span>
      </div>
      {summary.map((group) => (
        <div className="cc-gate" key={group.name}>
          <h3>
            {group.name} <span>{gateState(group.passing)}</span>
          </h3>
          <dl>
            {group.fields.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </>
  );
}

function Quarantine(props: Props) {
  const state = useGatewayRead('/quarantine', props.role === 'admin', props);
  if (state.status !== 'loaded') return <ReadNotice status={state.status} />;
  if (!Array.isArray(state.data)) return <ReadNotice status="unavailable" />;
  const rows = state.data.map(record);
  if (
    !rows.every(
      (row) =>
        typeof row.principalId === 'string' &&
        typeof row.reason === 'string' &&
        typeof row.quarantinedAt === 'string' &&
        ['active', 'released', 'escalated'].includes(String(row.status)),
    )
  )
    return <ReadNotice status="unavailable" />;
  if (!rows.length) return <p>No quarantine records returned.</p>;
  return (
    <ul>
      {rows.map((row) => (
        <li key={JSON.stringify([row.principalId, row.quarantinedAt])}>
          <strong>
            {String(row.principalId)} · {String(row.status)}
          </strong>
          <div>{String(row.reason)}</div>
          <small>{String(row.quarantinedAt)}</small>
        </li>
      ))}
    </ul>
  );
}

const tools: [ConnectedView, string, string][] = [
  [
    'compliance',
    'Governance',
    'Review findings, feedback alignment, approvals and budget extensions.',
  ],
  [
    'policy',
    'Policy playground',
    'Compare drafts using the partial TypeScript evaluator. Gemini is optional. A rule-based fallback can generate suggestions.',
  ],
  [
    'decisions',
    'Decisions',
    'Inspect policy outcomes and chain health, including unverifiable legacy history.',
  ],
  [
    'verify',
    'Receipt verifier',
    'Check an original envelope with gateway keys. A valid signature cannot establish execution.',
  ],
  [
    'ledger',
    'Transactions',
    'Review the development ledger. Field masking is heuristic and no money moves.',
  ],
  ['forensics', 'Forensics', 'Review command evidence and role-scoped compliance records.'],
  [
    'sandbox',
    'Sandbox',
    'Inspect drift and playbooks. Execution needs an isolated runtime. Syscall displays are simulated.',
  ],
];

export function AgentReadiness(props: Props) {
  const [showQuarantine, setShowQuarantine] = useState(false);
  const signedIn = props.role !== 'unauthenticated' && !!props.token;

  return (
    <div className="cc-split cc-readiness">
      <section className="cc-surface">
        <h2>Connected · agent checks</h2>
        <p className="cc-description">
          The gateway reports tracker state for the current workspace. Even passing checks cannot
          authorize a tool, commit or release. An active breaker can still block operations.
        </p>
        {signedIn ? <Gates key={props.refresh} {...props} /> : <p>Sign in to read agent checks.</p>}
        {signedIn && props.role === 'admin' && (
          <div className="cc-gate">
            <button
              className="cc-secondary-button"
              type="button"
              aria-expanded={showQuarantine}
              onClick={() => setShowQuarantine((value) => !value)}
            >
              {showQuarantine ? 'Hide quarantine records' : 'Review quarantine records'}
            </button>
            {showQuarantine && (
              <>
                <p>
                  Admin · read only. Dossiers, interviews and changes to quarantine remain in the
                  gateway API.
                </p>
                <Quarantine key={props.refresh} {...props} />
              </>
            )}
          </div>
        )}
        <details>
          <summary>API and integration boundaries</summary>
          <p>
            <strong>Connected</strong> · GET /api/status/agent-readiness reads the trackers.
            Requirements and synthesis reports come from the PLM and IBP APIs. MCP clients use /mcp
            for discovery and supported tool calls.
          </p>
          <p>
            <strong>Optional</strong> · The model router only recommends a model. PostgreSQL and
            remote signing require separate configuration. The GitHub receipt action runs on a
            prepared runner.
          </p>
          <p>
            <strong>Experimental</strong> · Approval aggregation includes simulated key arithmetic.
            Use the individual attestations for review. Production authentication remains blocked.
          </p>
        </details>
      </section>
      <section className="cc-surface">
        <h2>Continue in the console</h2>
        <p className="cc-description">
          Opening a workspace preserves your role and does not submit a change.
        </p>
        {tools.map(([view, name, description]) => (
          <div className="cc-gate" key={view}>
            <button className="cc-text-button" type="button" onClick={() => props.onNavigate(view)}>
              Open {name} <span aria-hidden="true">→</span>
            </button>
            <p>{description}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
