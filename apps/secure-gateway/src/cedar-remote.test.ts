process.env.FIDUSGATE_TEST = 'true';
import test from 'node:test';
import assert from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  boundedCommandLine,
  buildCedarDaemonContext,
  daemonFailureMustDeny,
  queryCedarDaemon,
  resolveCedarDecision,
} from './cedar-remote';
import { MAX_COMMAND_LINE_LENGTH } from './command-auditor';

test('daemonFailureMustDeny defaults true; TS fallback is explicit opt-in', () => {
  assert.equal(
    daemonFailureMustDeny({
      FIDUSGATE_RUNTIME: 'production',
      CEDAR_DAEMON_URL: 'http://localhost:50051/authorize',
    }),
    true
  );
  assert.equal(
    daemonFailureMustDeny({ NODE_ENV: 'development', CEDAR_DAEMON_URL: 'http://localhost:50051/authorize' }),
    true
  );
  assert.equal(
    daemonFailureMustDeny({ FIDUSGATE_ALLOW_TS_EVALUATOR_FALLBACK: 'true', NODE_ENV: 'development' }),
    false
  );
});

test('unsafe cedar daemon URL fails closed without localhost rewrite', async () => {
  const result = await queryCedarDaemon(
    { principal: 'p', action: 'a', context: {} },
    { CEDAR_DAEMON_URL: 'http://evil.example/authorize' },
  );
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.match(result.reason, /CEDAR_DAEMON_URL|Invalid/);
  }
});

test('boundedCommandLine uses the command-auditor length cap', () => {
  const long = 'a'.repeat(MAX_COMMAND_LINE_LENGTH + 50);
  assert.equal(boundedCommandLine(long).length, MAX_COMMAND_LINE_LENGTH);
});

test('gateway and MCP call sites share resolveCedarDecision', () => {
  const indexSrc = fs.readFileSync(path.resolve(__dirname, '../src/index.ts'), 'utf8');
  const mcpSrc = fs.readFileSync(path.resolve(__dirname, '../src/mcp-server.ts'), 'utf8');
  assert.match(indexSrc, /resolveCedarDecision\(/);
  assert.match(mcpSrc, /resolveCedarDecision\(/);
  assert.match(indexSrc, /buildCedarDaemonContext\(/);
  assert.match(mcpSrc, /buildCedarDaemonContext\(/);
});

test('only an explicit daemon allow with an empty error list grants the request', async (t) => {
  const responses: [string, 'allow' | 'deny'][] = [
    [JSON.stringify({ decision: 'allow', diagnostics: { reason: [], errors: [] } }), 'allow'],
    [JSON.stringify({ decision: 'deny', diagnostics: { errors: [] } }), 'deny'],
    [JSON.stringify({ diagnostics: { errors: [] } }), 'deny'],
    [JSON.stringify({ decision: 'allow', diagnostics: { errors: ['evaluation failed'] } }), 'deny'],
    [JSON.stringify({ decision: 'allow', diagnostics: {} }), 'deny'],
    [JSON.stringify({ decision: 'allow', diagnostics: { errors: '' } }), 'deny'],
    [JSON.stringify({ decision: 'allow' }), 'deny'],
    ['null', 'deny'],
    ['{', 'deny'],
  ];
  const fetchMock = t.mock.method(globalThis, 'fetch');
  for (const [body, expected] of responses) {
    fetchMock.mock.mockImplementation(async () => new Response(body, { status: 200 }));
    const decision = await resolveCedarDecision(
      { principal: 'reviewer', action: 'read', context: {} },
      () => assert.fail('a daemon reply must not trigger the development fallback'),
      { NODE_ENV: 'development', FIDUSGATE_ALLOW_TS_EVALUATOR_FALLBACK: 'true' },
    );
    assert.equal(decision, expected, body);
  }
});

test('redirects and client errors deny even with development fallback enabled', async (t) => {
  const input = { principal: 'fixture', action: 'read_file', context: {} };
  const env = {
    NODE_ENV: 'development',
    FIDUSGATE_ALLOW_TS_EVALUATOR_FALLBACK: 'true',
    CEDAR_DAEMON_TOKEN: 'fixture',
  };
  const fallback = t.mock.fn(() => 'allow' as const);
  const fetchMock = t.mock.method(globalThis, 'fetch');
  const statuses = [300, 301, 302, 303, 304, 307, 308, 399, 400, 401, 403, 404, 408, 429, 499];
  for (const status of statuses) {
    const body = status === 304 ? null : JSON.stringify({ decision: 'allow', diagnostics: { errors: [] } });
    fetchMock.mock.mockImplementation(async () => new Response(body, {
      status,
      headers: { Location: 'https://redirect.invalid/authorize' },
    }));
    assert.equal(await resolveCedarDecision(input, fallback, env), 'deny', String(status));
    const request = fetchMock.mock.calls.at(-1)?.arguments[1];
    assert.equal(request?.redirect, 'manual');
    assert.equal(new Headers(request?.headers).get('X-Cedar-Daemon-Token'), 'fixture');
  }
  assert.equal(fetchMock.mock.callCount(), statuses.length);
  for (const [key, value] of [['type', 'opaqueredirect'], ['redirected', true]] as const) {
    const reply = Response.json({ decision: 'allow', diagnostics: { errors: [] } });
    Object.defineProperty(reply, key, { value });
    fetchMock.mock.mockImplementation(async () => reply);
    assert.equal(await resolveCedarDecision(input, fallback, env), 'deny', key);
  }
  assert.equal(fallback.mock.callCount(), 0);
});

test('an unavailable daemon still requires explicit nonproduction fallback', async (t) => {
  const input = { principal: 'fixture', action: 'read_file', context: {} };
  const fetchMock = t.mock.method(globalThis, 'fetch');
  for (const failure of ['unreachable', 'server-error']) {
    fetchMock.mock.mockImplementation(async () => {
      if (failure === 'unreachable') throw new Error('offline');
      return new Response(null, { status: 503 });
    });
    const fallback = t.mock.fn(() => 'allow' as const);
    const enabled = { FIDUSGATE_ALLOW_TS_EVALUATOR_FALLBACK: 'true' };
    assert.equal(await resolveCedarDecision(input, fallback, {}), 'deny');
    assert.equal(await resolveCedarDecision(input, fallback, {
      ...enabled, FIDUSGATE_RUNTIME: 'production',
    }), 'deny');
    assert.equal(fallback.mock.callCount(), 0);
    assert.equal(await resolveCedarDecision(input, fallback, {
      ...enabled, NODE_ENV: 'development',
    }), 'allow');
    assert.equal(fallback.mock.callCount(), 1);
  }
});

function trackerState(requirement: string | null) {
  return {
    quarantine: { active: false },
    devops: { pipeline_passed: false, security_audited: false, ham_drift_checked: false },
    ibp: {
      cross_functional_synthesized: false,
      budget_aligned: true,
      budget_exhaustion_percentage: 12,
    },
    plm: {
      active_requirement_id: requirement,
      associated_tests_written: false,
      has_api_drift: false,
      drift_verified: false,
      release_version_updated: false,
      changelog_updated: false,
      has_active_feedback: false,
      feedback_aligned: true,
    },
  };
}

test('only daemon requests encode an unset requirement as the Tier 7 empty string', async (t) => {
  const state = trackerState(null);
  const args = { path: 'apps/example/file.ts', plm: { active_requirement_id: 'untrusted' } };
  const context = buildCedarDaemonContext(args, state);
  const input = { principal: 'fixture', action: 'write_file', context };
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('offline');
  });
  const fallback = t.mock.fn(() => {
    assert.strictEqual(state.plm.active_requirement_id, null);
    return 'deny' as const;
  });

  assert.equal(await resolveCedarDecision(input, fallback, {
    NODE_ENV: 'production',
    FIDUSGATE_ALLOW_TS_EVALUATOR_FALLBACK: 'true',
  }), 'deny');
  assert.equal(fallback.mock.callCount(), 0);
  assert.equal(await resolveCedarDecision(input, fallback, {
    NODE_ENV: 'development',
    FIDUSGATE_ALLOW_TS_EVALUATOR_FALLBACK: 'true',
  }), 'deny');
  assert.equal(fallback.mock.callCount(), 1);
  const body = JSON.parse(String(fetchMock.mock.calls[0].arguments[1]?.body));
  assert.deepStrictEqual(body.context, {
    ...state,
    path: args.path,
    commandLine: '',
    plm: { ...state.plm, active_requirement_id: '' },
  });
});

test('only trusted subagent state reaches Cedar, including false and zero values', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ decision: 'deny', diagnostics: { errors: [] } }),
  );
  const args = {
    path: 'apps/example/file.ts',
    ibp: { subagent_id: 'forged', subagent_budget_aligned: true },
    quarantine: { active: false },
  };
  for (const aligned of [false, true]) {
    const state = trackerState('REQ-101');
    const ibp = {
      ...state.ibp,
      subagent_id: 'worker-1',
      subagent_budget_aligned: aligned,
      subagent_budget_exhaustion_percentage: aligned ? 0 : 100,
    };
    const context = buildCedarDaemonContext(args, {
      ...state,
      quarantine: { active: true },
      ibp,
    });
    const result = await queryCedarDaemon({ principal: 'fixture', action: 'read_file', context }, {});
    assert.deepStrictEqual(result, { ok: true, decision: 'deny' });
    const body = JSON.parse(String(fetchMock.mock.calls.at(-1)?.arguments[1]?.body));
    assert.deepStrictEqual(body.context.ibp, ibp);
    assert.deepStrictEqual(body.context.quarantine, { active: true });
    assert.deepStrictEqual(body.context.plm, state.plm);
  }
});
