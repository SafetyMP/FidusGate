import test from 'node:test';
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import {
  declaredTokenUsage,
  IBPComplianceTracker,
  MAX_SYNTHESIS_REPORT_LEN,
  PLMComplianceTracker,
  TrackerInputError,
} from './compliance-trackers';
import * as os from 'node:os';
import * as path from 'node:path';
import { type ForensicDossier, interviewRequest } from './interview-engine';
import {
  assertAllowlistedAbsoluteUrl,
  assertSafePolicyText,
  assertSafeSubagentId,
  gatewayLogLine,
  replaceGatewayFile,
  safeRecordKey,
  assertSafeRelativePath,
  MAX_LOG_VALUE_LEN,
  resolveInsideWorkspace,
  resolveJailedWritePath,
  sanitizeLogMeta,
  sanitizeLogValue,
} from './security-sanitize';

test('assertSafeRelativePath rejects absolute and non-canonical paths', () => {
  assert.equal(assertSafeRelativePath('apps/secure-gateway/src/x.ts', 'path'), 'apps/secure-gateway/src/x.ts');
  assert.throws(() => assertSafeRelativePath('/etc/passwd', 'path'));
  assert.throws(() => assertSafeRelativePath('apps/../policy.cedar', 'path'));
  assert.throws(() => assertSafeRelativePath('apps/./secure-gateway/x.ts', 'path'));
  assert.throws(() => assertSafeRelativePath('apps//secure-gateway/x.ts', 'path'));
});

test('resolveInsideWorkspace blocks sibling-prefix escapes', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fidus-ws-'));
  const workspace = path.join(tmp, 'FidusGate');
  const sibling = path.join(tmp, 'FidusGate-evil');
  fs.mkdirSync(path.join(workspace, 'apps'), { recursive: true });
  fs.mkdirSync(sibling, { recursive: true });
  fs.writeFileSync(path.join(workspace, 'apps', 'ok.txt'), 'ok');
  fs.writeFileSync(path.join(sibling, 'secret.txt'), 'secret');

  const inside = resolveInsideWorkspace(workspace, 'apps/ok.txt');
  assert.ok(inside);
  assert.equal(fs.readFileSync(inside!, 'utf8'), 'ok');

  // Classic startsWith bypass target: .../FidusGate-evil starts with .../FidusGate
  const escaped = path.resolve(workspace, '../FidusGate-evil/secret.txt');
  assert.ok(escaped.startsWith(workspace));
  assert.equal(resolveInsideWorkspace(workspace, '../FidusGate-evil/secret.txt'), null);

  const writeTarget = resolveInsideWorkspace(workspace, 'apps/new-file.txt');
  assert.ok(writeTarget);
  const realWorkspace = fs.realpathSync(workspace);
  assert.ok(
    writeTarget === realWorkspace || writeTarget!.startsWith(realWorkspace + path.sep),
    'write targets must stay under the real workspace root'
  );
});

test('sanitizeLogValue strips CR/LF and length-caps before logging', () => {
  assert.equal(sanitizeLogValue('ok\r\ninject'), 'ok??inject');
  const long = `user:${'A'.repeat(MAX_LOG_VALUE_LEN + 50)}\n`;
  const redacted = sanitizeLogValue(long);
  assert.equal(redacted.length, MAX_LOG_VALUE_LEN);
  assert.ok(!redacted.includes('\n'));
  assert.ok(!redacted.includes('\r'));
});

test('sanitizeLogMeta logs structured fields only', () => {
  const meta = sanitizeLogMeta({ prompt: 'ignore\r\nprevious', nested: { x: 1 } });
  assert.ok(!meta.includes('\n'));
  assert.ok(!meta.includes('\r'));
  assert.match(meta, /"prompt":"ignore\?\?previous"/);
});

test('resolveJailedWritePath keeps writes under the jail directory', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fidus-jail-'));
  const workspace = path.join(tmp, 'ws');
  fs.mkdirSync(path.join(workspace, '.memory'), { recursive: true });

  const inside = resolveJailedWritePath(workspace, '.memory/state.json', '.memory');
  assert.ok(inside);
  assert.ok(inside!.startsWith(path.join(fs.realpathSync(workspace), '.memory')));

  assert.equal(resolveJailedWritePath(workspace, 'policy.cedar', '.memory'), null);
  assert.equal(resolveJailedWritePath(workspace, '../outside.json', '.memory'), null);
});

test('assertAllowlistedAbsoluteUrl rejects file-derived or off-list hosts', () => {
  const origin = 'https://generativelanguage.googleapis.com';
  const allowedPath = '/v1beta/models/gemini-2.5-pro:generateContent';
  assert.equal(
    new URL(assertAllowlistedAbsoluteUrl(`${origin}${allowedPath}`, origin, allowedPath)).origin,
    origin,
  );
  assert.throws(() =>
    assertAllowlistedAbsoluteUrl('https://evil.example/v1beta/models/gemini-2.5-pro:generateContent', origin, allowedPath),
  );
  assert.throws(() => assertAllowlistedAbsoluteUrl('https://generativelanguage.googleapis.com/other', origin, allowedPath));
});

test('gateway logs keep one bounded structured line even with unsupported metadata', () => {
  const circular: Record<string, unknown> = {};
  circular.loop = circular;
  const line = gatewayLogLine('warn', 'one\n\r\t\u0085\u2028\u2029two %s', {
    nested: { token: 'example-leak', ok: true },
    Authorization: 'example-leak',
    circular,
    large: 123n,
    unsupported: Symbol('ignored'),
  });
  assert.doesNotMatch(line, /[\n\r\t\u0085\u2028\u2029]|example-leak/);
  const parsed = JSON.parse(line);
  assert.equal(parsed.message, 'one??????two %s');
  assert.equal(JSON.parse(parsed.meta).Authorization, '[redacted]');
  assert.match(parsed.meta, /unserializable/);
});

test('record identifiers cannot select prototype properties', () => {
  for (const key of ['constructor', '__proto__', 'toString']) {
    assert.throws(() => assertSafeSubagentId(key));
    assert.throws(() => safeRecordKey(key, 'principal'));
  }
  assert.equal(assertSafeSubagentId('worker_012'), 'worker_012');
});

test('policy text must round-trip within the UTF-8 byte budget', () => {
  assert.equal(assertSafePolicyText('aé', 3), 'aé');
  assert.throws(() => assertSafePolicyText('aé', 2), /maximum length/);
  assert.throws(() => assertSafePolicyText('\ud800', 5), /Unicode/);
});

test('jailed writes reject links and preserve the prior document on oversize', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fidus-files-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const memory = path.join(root, '.memory');
  fs.mkdirSync(memory);
  fs.mkdirSync(path.join(root, 'other'));
  fs.symlinkSync(path.join(root, 'other'), path.join(memory, 'linked'), 'dir');
  fs.symlinkSync(path.join(root, 'missing'), path.join(memory, 'dangling'), 'dir');
  for (const relative of ['.memory/linked/doc', '.memory/dangling/doc', '/.memory/doc', '.memory/../.memory/doc']) {
    assert.equal(resolveJailedWritePath(root, relative, '.memory'), null);
  }
  const target = resolveJailedWritePath(root, '.memory/state.json', '.memory');
  assert.ok(target);
  replaceGatewayFile(target, '{}', 2);
  replaceGatewayFile(target, '"é"', 4);
  assert.throws(() => replaceGatewayFile(target, '"éé"', 5), /byte limit/);
  assert.equal(fs.readFileSync(target, 'utf8'), '"é"');
  if (process.platform !== 'win32') assert.equal(fs.statSync(target).mode & 0o077, 0);
  assert.throws(() => replaceGatewayFile(memory, '{}', 2));
  assert.deepEqual(fs.readdirSync(root).sort(), ['.memory', 'other']);
});

test('interviews preserve local evidence and send only a bounded question and counts', () => {
  const raw = 'synthetic-private-detail';
  const dossier: ForensicDossier = {
    quarantineRecord: { principalId: raw, quarantinedAt: raw, reason: raw, evidence: [raw], status: 'active' },
    commandLogs: [{ command: raw, timestamp: raw, cedarDecision: 'deny' }],
    gitCommits: [{ sha: raw, date: raw, subject: raw, diff: raw }],
    cedarDenials: 1,
  };
  const payload = interviewRequest(dossier, 'a'.repeat(5000));
  assert.ok(!payload.includes(raw));
  const parts = JSON.parse(payload).contents[0].parts;
  assert.deepEqual(JSON.parse(parts[0].text), { recordedCommands: 1, deniedCommands: 1, referencedCommits: 1 });
  assert.equal(parts[1].text.length, 4096);
  assert.equal(dossier.commandLogs[0].command, raw);
});

function withTrackerWorkspace(check: () => void) {
  const previous = process.cwd();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fidus-trackers-'));
  try {
    process.chdir(root);
    check();
  } finally {
    process.chdir(previous);
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('requirement registration validates the original value before changing the gate', () => {
  withTrackerWorkspace(() => {
    const events: string[] = [];
    const plm = new PLMComplianceTracker((name) => events.push(name));
    plm.setRequirement('REQ-101');
    plm.onFileModified('packages/core-types/src/index.ts');
    const before = structuredClone(plm.getState());
    for (const id of [null, 77, ['REQ-101'], {}, '', ' ', 'REQ\n101', 'a'.repeat(129)]) {
      assert.throws(() => plm.setRequirement(id), TrackerInputError);
    }
    assert.deepEqual(plm.getState(), before);
    assert.deepEqual(new PLMComplianceTracker(() => {}).getState(), before);
    assert.equal(events.length, 2);
    plm.setRequirement('a'.repeat(128));
    assert.equal(plm.getState().hasApiDrift, true);
    assert.equal(plm.getState().driftVerified, false);
    assert.deepEqual(plm.getState().modifiedFiles, []);
  });
});

test('synthesis rejects malformed reports and preserves exact evidence without report text', () => {
  withTrackerWorkspace(() => {
    const events: unknown[] = [];
    const ibp = new IBPComplianceTracker((_, data) => events.push(data));
    ibp.invalidateSynthesis();
    const invalid = [
      null, false, {}, ['a'.repeat(50)], 'a'.repeat(49) + ' ',
      'a'.repeat(MAX_SYNTHESIS_REPORT_LEN + 1), 'a'.repeat(50) + '\0', 'a'.repeat(50) + '\ud800',
    ];
    for (const report of invalid) assert.throws(() => ibp.submitSynthesis(report), TrackerInputError);
    assert.equal(events.length, 1);
    assert.equal(ibp.getState().crossFunctionalSynthesized, false);
    for (const report of ['  ' + 'é'.repeat(50) + '\n', 'x'.repeat(MAX_SYNTHESIS_REPORT_LEN)]) {
      ibp.submitSynthesis(report);
      ibp.recordSubagentTokenUsage('worker', 10);
      const saved = fs.readFileSync('.memory/ibp-compliance-state.json', 'utf8');
      assert.ok(!saved.includes(report.trim()));
      assert.ok(!JSON.stringify(events).includes(report.trim()));
      assert.deepEqual(JSON.parse(saved).lastSynthesisEvidence, {
        sha256: createHash('sha256').update(report).digest('hex'),
        utf8Bytes: Buffer.byteLength(report),
        source: 'submission',
      });
      assert.deepEqual(new IBPComplianceTracker(() => {}).getState(), ibp.getState());
    }
  });
});

test('legacy evidence is projected on read and migrated on the next ordinary save', () => {
  withTrackerWorkspace(() => {
    const initial = new IBPComplianceTracker(() => {}).getState();
    const file = '.memory/ibp-compliance-state.json';
    const report = 'legacy text '.repeat(6);
    const legacy = JSON.stringify({ ...initial, lastSynthesisReport: report });
    fs.writeFileSync(file, legacy);
    const ibp = new IBPComplianceTracker(() => {});
    assert.equal(fs.readFileSync(file, 'utf8'), legacy);
    assert.equal('lastSynthesisReport' in ibp.getState(), false);
    assert.equal(ibp.getState().lastSynthesisEvidence?.source, 'legacy-snapshot');
    ibp.recordTokenUsage(1);
    assert.ok(!fs.readFileSync(file, 'utf8').includes(report));
    ibp.submitSynthesis(report);
    ibp.clearTasks();
    const reset = new IBPComplianceTracker(() => {}).getState();
    assert.equal(reset.lastSynthesisEvidence, undefined);
    assert.equal(reset.lastSynthesisTimestamp, undefined);
    fs.writeFileSync(file, JSON.stringify({ ...initial, lastSynthesisReport: 'short' }));
    assert.equal(new IBPComplianceTracker(() => {}).getState().crossFunctionalSynthesized, false);

    const plm = new PLMComplianceTracker(() => {});
    fs.writeFileSync('.memory/plm-compliance-state.json', JSON.stringify({
      ...plm.getState(), activeRequirementId: ['REQ-101'], associatedTestsWritten: true,
    }));
    const restored = new PLMComplianceTracker(() => {}).getState();
    assert.equal(restored.activeRequirementId, null);
    assert.equal(restored.associatedTestsWritten, false);
  });
});

test('failed tracker writes cannot publish a successful registration or synthesis', () => {
  withTrackerWorkspace(() => {
    const events: string[] = [];
    const plm = new PLMComplianceTracker((name) => events.push(name));
    const ibp = new IBPComplianceTracker((name) => events.push(name));
    plm.setRequirement('REQ-101');
    ibp.invalidateSynthesis();
    const before = structuredClone([plm.getState(), ibp.getState()]);
    fs.renameSync('.memory', 'saved');
    fs.writeFileSync('.memory', 'blocked');
    assert.throws(() => plm.setRequirement('REQ-202'), /EEXIST|ENOTDIR|jail/);
    assert.throws(() => ibp.submitSynthesis('R'.repeat(50)), /EEXIST|ENOTDIR|jail/);
    assert.deepEqual([plm.getState(), ibp.getState()], before);
    assert.deepEqual(events, ['plm_state_updated', 'ibp_state_updated']);
  });
});

test('failed updates cannot clear PLM gates, reset budgets or alter retained feedback', () => {
  withTrackerWorkspace(() => {
    const events: string[] = [];
    const plm = new PLMComplianceTracker((name) => events.push(name));
    const ibp = new IBPComplianceTracker((name) => events.push(name));
    plm.setRequirement('REQ-101');
    plm.onFileModified('packages/core-types/src/index.ts');
    plm.addFeedback('QA', 'Review required', 'warn');
    ibp.recordSubagentTokenUsage('worker', 5, 4);
    ibp.invalidateSynthesis();
    const before = structuredClone([plm.getState(), ibp.getState()]);
    events.length = 0;
    fs.renameSync('.memory', 'saved');
    fs.writeFileSync('.memory', 'blocked');
    const attempts = [
      () => plm.verifyDrift(),
      () => plm.alignFeedback('REQ-101', 'checked'),
      () => plm.addFeedback('QA', 'Rejected', 'critical'),
      () => plm.onFileModified('apps/example.test.ts'),
      () => plm.onPublishAttempt(),
      () => plm.clearTasks(),
      () => ibp.addTokenBudget(1000),
      () => ibp.recordTokenUsage(1),
      () => ibp.recordSubagentTokenUsage('worker', 10, 100),
      () => ibp.logTask('generic', 'task'),
      () => ibp.clearTasks(),
    ];
    for (const attempt of attempts) {
      assert.throws(attempt, /EEXIST|ENOTDIR|jail/);
      assert.deepEqual([plm.getState(), ibp.getState()], before);
    }
    assert.deepEqual(events, []);
    assert.equal(ibp.isSubagentBudgetAligned('worker'), false);
  });
});

test('oversize feedback rejection leaves a writable snapshot and no unpublished directives', () => {
  withTrackerWorkspace(() => {
    const plm = new PLMComplianceTracker(() => {});
    const file = '.memory/plm-compliance-state.json';
    const entry = { timestamp: '2026-12-13', role: 'QA', comment: 'x'.repeat(8192), severity: 'info' };
    const state = { ...plm.getState(), historicalFeedback: Array(252).fill(entry) };
    fs.writeFileSync(file, JSON.stringify(state, null, 2));
    const tracker = new PLMComplianceTracker(() => {});
    assert.throws(() => tracker.addFeedback('QA', 'y'.repeat(8192), 'critical'), /byte limit/);
    assert.deepEqual(tracker.getState(), state);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), state);
    tracker.addFeedback('QA', 'Short update', 'info');
    assert.equal(tracker.getState().historicalFeedback.length, 253);
  });
});

test('a source edit still closes the in-memory gates on storage failure', () => {
  withTrackerWorkspace(() => {
    const plm = new PLMComplianceTracker(() => {});
    const ibp = new IBPComplianceTracker(() => {});
    fs.renameSync('.memory', 'saved');
    fs.writeFileSync('.memory', 'blocked');
    assert.throws(() => ibp.invalidateSynthesis());
    assert.throws(() => plm.onFileModified('packages/core-types/src/index.ts'));
    assert.equal(ibp.getState().crossFunctionalSynthesized, false);
    assert.equal(plm.getState().hasApiDrift, true);
    assert.equal(plm.getState().driftVerified, false);
    assert.equal(plm.getState().associatedTestsWritten, false);
  });
});

test('PLM keeps valid role labels and multiline comments, rejects invalid fields and paths', () => {
  withTrackerWorkspace(() => {
    const events: string[] = [];
    const plm = new PLMComplianceTracker((name) => events.push(name));
    const comment = 'Review café usage.\nConfirm with QA. ✔';
    for (const role of ['SRE/DevOps', 'Product Owner', 'Lead Architect', 'Auditor']) {
      plm.addFeedback(role, comment, 'warn');
    }
    const original = structuredClone(plm.getState());
    assert.deepEqual(original.activeDirectives, Array(4).fill(comment));
    for (const role of [[], true, ' ', 'QA\n', 'x'.repeat(129)]) {
      assert.throws(() => plm.addFeedback(role, comment, 'info'), TrackerInputError);
    }
    for (const text of [null, {}, ' ', 'x\0y', '\ud800', 'x'.repeat(8193)]) {
      assert.throws(() => plm.addFeedback('QA', text, 'warn'), TrackerInputError);
      assert.throws(() => plm.alignFeedback('REQ-1', text), TrackerInputError);
    }
    for (const severity of ['error', 'INFO', ['warn'], 1]) {
      assert.throws(() => plm.addFeedback('QA', comment, severity), TrackerInputError);
    }
    for (const file of ['/apps/test.ts', 'apps/../a', 'apps//a', 'apps/' + 'a'.repeat(508)]) {
      assert.throws(() => plm.onFileModified(file), TrackerInputError);
    }
    assert.equal(events.length, 4);
    assert.deepEqual(plm.getState(), original);
    assert.deepEqual(new PLMComplianceTracker(() => {}).getState(), original);
    plm.addFeedback('QA', 'x'.repeat(8192), 'info');
    plm.onFileModified('apps/example.test.ts');
    assert.equal(plm.getState().associatedTestsWritten, true);
  });
});

test('IBP rejects negative, malformed, fractional and overflowing budget updates before saving', () => {
  withTrackerWorkspace(() => {
    const events: string[] = [];
    const ibp = new IBPComplianceTracker((name) => events.push(name));
    const initial = structuredClone(ibp.getState());
    for (const amount of [-1, NaN, Infinity, 0.1, Number.MAX_SAFE_INTEGER + 1, '100', null]) {
      // Simulate untyped request and storage inputs at the JavaScript boundary.
      assert.throws(() => Reflect.apply(ibp.recordTokenUsage, ibp, [amount]), TrackerInputError);
      assert.throws(() => Reflect.apply(ibp.addTokenBudget, ibp, [amount]), TrackerInputError);
      assert.throws(() => Reflect.apply(ibp.recordSubagentTokenUsage, ibp, ['worker', 1, amount]), TrackerInputError);
    }
    assert.throws(() => ibp.addTokenBudget(0), TrackerInputError);
    assert.throws(() => ibp.addTokenBudget(Number.MAX_SAFE_INTEGER), TrackerInputError);
    assert.deepEqual(ibp.getState(), initial);
    assert.equal(events.length, 0);
    ibp.recordSubagentTokenUsage('worker', Number.MAX_SAFE_INTEGER, 0);
    assert.equal(ibp.isSubagentBudgetAligned('worker'), false);
    assert.throws(() => ibp.recordTokenUsage(1), TrackerInputError);
    assert.throws(() => ibp.recordSubagentTokenUsage('worker', 1), TrackerInputError);
    assert.equal(events.length, 1);
    assert.deepEqual(new IBPComplianceTracker(() => {}).getState(), ibp.getState());
  });
});

function sqlUsage(fields: Record<string, unknown>) {
  return declaredTokenUsage(fields, 'postgres');
}

test('declared usage respects receipt INTEGER columns and distinguishes zero from absence', () => {
  const max = 2_147_483_647;
  assert.equal(sqlUsage({}), undefined);
  assert.equal(sqlUsage({ actualTokensCached: 0 }), undefined);
  assert.equal(sqlUsage({ args: { actualTokensOutput: 7 } }), undefined);
  assert.equal(sqlUsage({ actualTokensInput: 0 }), 0);
  assert.equal(sqlUsage({ actualTokensOutput: 0 }), 0);
  assert.equal(sqlUsage({ actualTokensOutput: 1, path: 'apps/a' }), 1);
  assert.equal(sqlUsage({ actualTokensInput: 12, actualTokensCached: 5, actualTokensOutput: 4 }), 11);
  assert.equal(sqlUsage({ actualTokensInput: max, actualTokensCached: max }), 0);
  assert.equal(sqlUsage({ actualTokensInput: max, actualTokensOutput: max }), 2 * max);
  for (const field of ['actualTokensInput', 'actualTokensOutput', 'actualTokensCached']) {
    for (const value of [null, false, '1', [1], {}, -1, 0.25, NaN, Infinity, max + 1]) {
      assert.throws(() => sqlUsage({ actualTokensInput: max, [field]: value }), TrackerInputError);
    }
  }
  assert.throws(() => sqlUsage({ actualTokensCached: 1 }), TrackerInputError);
  assert.throws(() => sqlUsage({ actualTokensInput: 1, actualTokensCached: 2 }), TrackerInputError);
});

test('multiple valid charges and budget extensions may exceed one receipt field', () => {
  withTrackerWorkspace(() => {
    const ibp = new IBPComplianceTracker(() => {});
    const max = 2_147_483_647;
    const charge = sqlUsage({ actualTokensInput: max, actualTokensOutput: max });
    assert.equal(charge, 2 * max);
    assert.ok(charge !== undefined);
    ibp.recordTokenUsage(charge);
    ibp.recordSubagentTokenUsage('worker', charge, charge);
    ibp.addTokenBudget(2 * charge);
    const state = new IBPComplianceTracker(() => {}).getState();
    assert.equal(state.tokensConsumed, 2 * charge);
    assert.equal(state.tokenBudget, 80000 + 2 * charge);
    assert.deepEqual(state.subagentBudgets?.worker, { tokenBudget: charge, tokensConsumed: charge });
  });
});

test('JSON receipts and authorization retain safe counts independent of PostgreSQL column limits', () => {
  const max = Number.MAX_SAFE_INTEGER;
  for (const store of ['json', 'none'] as const) {
    assert.equal(declaredTokenUsage({ actualTokensInput: max, actualTokensOutput: 1, actualTokensCached: 1 }, store), max);
    assert.equal(declaredTokenUsage({ actualTokensInput: max, actualTokensOutput: max, actualTokensCached: max }, store), max);
    assert.throws(() => declaredTokenUsage({ actualTokensInput: max, actualTokensOutput: 1 }, store), TrackerInputError);
    assert.throws(() => declaredTokenUsage({ actualTokensOutput: max + 1 }, store), TrackerInputError);
    assert.throws(() => declaredTokenUsage({ actualTokensCached: 1 }, store), TrackerInputError);
  }
});

test('ordinary and subagent quotas use the exact floor at the Cedar 95% threshold', () => {
  withTrackerWorkspace(() => {
    const ibp = new IBPComplianceTracker(() => {});
    const max = Number.MAX_SAFE_INTEGER;
    ibp.addTokenBudget(max - 80000);
    ibp.recordSubagentTokenUsage('worker', 8646911284551351, max);
    assert.equal(ibp.getBudgetExhaustionPercentage(), 95);
    assert.equal(ibp.getSubagentBudgetExhaustionPercentage('worker'), 95);
    ibp.recordSubagentTokenUsage('worker', 1);
    assert.equal(ibp.getBudgetExhaustionPercentage(), 96);
    assert.equal(ibp.getSubagentBudgetExhaustionPercentage('worker'), 96);
  });
});
