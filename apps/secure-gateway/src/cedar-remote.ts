import { requiredCedarReplyFacts } from './cedar-reply-facts';
import { MAX_COMMAND_LINE_LENGTH } from './command-auditor';
import { shouldFailClosedOnDaemonError } from './production-profile';
import { assertSafeCedarDaemonUrl, untaintText } from './security-sanitize';

export type CedarDecision = 'allow' | 'deny';

export interface CedarDaemonQuery {
  principal: string;
  action: string;
  resource?: string;
  path?: string;
  commandLine?: string;
  context: Record<string, unknown>;
}

/**
 * Project the gateway's hydrated tracker records onto policy.cedarschema.
 * Tool arguments may contribute path and commandLine only. Keep the original
 * context (including PLM's null sentinel) intact for the local evaluator.
 */
export function buildCedarDaemonContext(
  args: { path?: unknown; commandLine?: unknown },
  state: {
    quarantine: { active: boolean };
    devops: { pipeline_passed: boolean; security_audited: boolean; ham_drift_checked: boolean };
    ibp: {
      cross_functional_synthesized: boolean;
      budget_aligned: boolean;
      budget_exhaustion_percentage: number;
      subagent_budget_aligned?: boolean;
      subagent_budget_exhaustion_percentage?: number;
      subagent_id?: string;
    };
    plm: {
      active_requirement_id: string | null;
      associated_tests_written: boolean;
      has_api_drift: boolean;
      drift_verified: boolean;
      release_version_updated: boolean;
      changelog_updated: boolean;
      has_active_feedback: boolean;
      feedback_aligned: boolean;
    };
  },
) {
  const { quarantine, devops, ibp, plm } = state;
  return {
    path: boundedPath(args.path),
    commandLine: boundedCommandLine(args.commandLine),
    quarantine: { active: quarantine.active },
    devops: {
      pipeline_passed: devops.pipeline_passed,
      security_audited: devops.security_audited,
      ham_drift_checked: devops.ham_drift_checked,
    },
    ibp: {
      cross_functional_synthesized: ibp.cross_functional_synthesized,
      budget_aligned: ibp.budget_aligned,
      budget_exhaustion_percentage: ibp.budget_exhaustion_percentage,
      // JSON omits undefined fields. A false alignment is an explicit Tier 6 denial.
      subagent_budget_aligned: ibp.subagent_budget_aligned,
      subagent_budget_exhaustion_percentage: ibp.subagent_budget_exhaustion_percentage,
      subagent_id: ibp.subagent_id,
    },
    plm: {
      // Tier 7 uses the empty string for "no active requirement".
      active_requirement_id: plm.active_requirement_id === null ? '' : plm.active_requirement_id,
      associated_tests_written: plm.associated_tests_written,
      has_api_drift: plm.has_api_drift,
      drift_verified: plm.drift_verified,
      release_version_updated: plm.release_version_updated,
      changelog_updated: plm.changelog_updated,
      has_active_feedback: plm.has_active_feedback,
      feedback_aligned: plm.feedback_aligned,
    },
  };
}

/**
 * POST /authorize to the configured daemon only. Redirects and client errors
 * are conclusive denials, even when development fallback is enabled.
 */
export async function queryCedarDaemon(
  input: CedarDaemonQuery,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ ok: true; decision: CedarDecision } | { ok: false; reason: string }> {
  const rawDaemonUrl = env.CEDAR_DAEMON_URL || 'http://localhost:50051/authorize';
  let daemonUrl: string;
  try {
    daemonUrl = assertSafeCedarDaemonUrl(rawDaemonUrl);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'unsafe cedar daemon url';
    return { ok: false, reason: message };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = env.CEDAR_DAEMON_TOKEN?.trim();
  if (token) {
    headers['X-Cedar-Daemon-Token'] = token;
  }

  try {
    const response = await fetch(daemonUrl, {
      method: 'POST',
      // Never forward the daemon token or context to a Location target.
      // Manual mode keeps redirects distinct from an unreachable daemon.
      redirect: 'manual',
      headers,
      body: JSON.stringify({
        principal: String(input.principal ?? ''),
        action: String(input.action ?? ''),
        resource: String(input.resource ?? input.action ?? ''),
        context: input.context,
      }),
      signal: AbortSignal.timeout(500),
    });
    if (
      response.redirected ||
      response.type === 'opaqueredirect' ||
      (response.status >= 300 && response.status < 500)
    ) {
      return { ok: true, decision: 'deny' };
    }
    if (!response.ok) {
      return { ok: false, reason: `daemon HTTP ${response.status}` };
    }
    // A successful HTTP response is the daemon's reply. Invalid decision
    // evidence is a denial, including when development fallback is enabled.
    const result = await response.json().catch(() => null);
    const errors: unknown = result?.diagnostics?.errors;
    const facts = {
      explicitAllow: result?.decision === 'allow',
      emptyErrorList: Array.isArray(errors) && errors.length === 0,
    };
    return {
      ok: true,
      decision: requiredCedarReplyFacts.every((fact) => facts[fact]) ? 'allow' : 'deny',
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'daemon unreachable';
    return { ok: false, reason: message };
  }
}

export function daemonFailureMustDeny(env: NodeJS.ProcessEnv = process.env): boolean {
  return shouldFailClosedOnDaemonError(env);
}

/**
 * Shared HTTP/MCP Cedar decision: daemon first; TS fallback only when explicitly allowed.
 */
export async function resolveCedarDecision(
  input: CedarDaemonQuery,
  tsFallback: () => CedarDecision,
  env: NodeJS.ProcessEnv = process.env,
): Promise<CedarDecision> {
  const remote = await queryCedarDaemon(input, env);
  if (remote.ok) {
    return remote.decision;
  }
  if (daemonFailureMustDeny(env)) {
    return 'deny';
  }
  return tsFallback();
}

export function boundedCommandLine(value: unknown): string {
  return untaintText(value ?? '', MAX_COMMAND_LINE_LENGTH);
}

export function boundedPath(value: unknown): string {
  return untaintText(value ?? '', 512);
}
