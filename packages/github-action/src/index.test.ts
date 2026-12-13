import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { generateKeyPair, LocalKMSProvider } from '@fidusgate/crypto-utils';

const hash = 'a'.repeat(40);
const { publicKeyHex, privateKeyHex } = generateKeyPair();
const receipt = new LocalKMSProvider().signPayload(
  {
    type: 'synthetic',
    tool_name: 'test',
    decision: 'allow',
    issuer_id: 'unit',
    issued_at: new Date().toISOString(),
    policy_digest: 'fixture',
  },
  privateKeyHex,
  'unit',
);
const json = JSON.stringify(receipt);
const marker = `[fidusgate:receipt:${Buffer.from(json).toString('base64')}]`;
const valid = `${hash}\0subject | with pipes\n\n${marker}\n\0`;

function check(
  log: string,
  options: { gitFailure?: boolean; cached?: string; workflow?: string; key?: string } = {},
) {
  const cwd = mkdtempSync(join(tmpdir(), 'fidus-action-'));
  try {
    // A synthetic executable keeps this test independent of real history, Git config and credentials.
    const command = options.gitFailure ? 'exit 128' : '/bin/cat history';
    writeFileSync(join(cwd, 'git'), `#!/bin/sh\n${command}\n`, { mode: 0o700 });
    writeFileSync(join(cwd, 'history'), log);
    if (options.cached) {
      mkdirSync(join(cwd, '.memory', 'receipts'), { recursive: true });
      writeFileSync(join(cwd, '.memory', 'receipts', `${hash}.json`), options.cached);
    }
    if (options.workflow) {
      mkdirSync(join(cwd, '.github', 'workflows'), { recursive: true });
      writeFileSync(join(cwd, '.github', 'workflows', 'fixture.yml'), options.workflow);
    }
    const result = spawnSync(process.execPath, [join(__dirname, 'index.js')], {
      cwd,
      env: { PATH: cwd, HOME: cwd, INPUT_FIDUSGATE_ROOT_KEY: options.key ?? publicKeyHex },
      encoding: 'utf8',
    });
    assert.ifError(result.error);
    return result;
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
}

test('a failing git log cannot report a passing check', () => {
  const result = check('', { gitFailure: true });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Could not read recent Git history/);
  assert.doesNotMatch(result.stdout, /checks passed/);
});

test('empty, truncated or malformed history fails before receipt lookup', () => {
  for (const log of ['', valid.slice(0, -1), 'bad-id\0message\0', valid + valid.repeat(5)]) {
    const result = check(log);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Could not read recent Git history/);
  }
});

test('multiline embedded receipts and cached receipts both verify', () => {
  const log = valid.replace(hash, 'b'.repeat(64)) + `${hash}\0ordinary message\0`;
  const result = check(log, { cached: json });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Checking receipts for 2 recent commits/);
  assert.equal(result.stdout.match(/Receipt signature verified/g)?.length, 2);
});

test('a later missing receipt fails the entire history check', () => {
  const result = check(valid + `${'c'.repeat(40)}\0no receipt\0`);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Receipt missing/);
});

test('an invalid embedded receipt cannot be rescued by the cache', () => {
  const result = check(`${hash}\0[fidusgate:receipt:invalid]\0`, { cached: json });
  assert.equal(result.status, 1);
});

test('altering the cached payload invalidates its signature', () => {
  const result = check(`${hash}\0message\0`, { cached: json.replace('"allow"', '"deny"') });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /signature verification failed/);
});

test('required input and workflow checks remain independent gates', () => {
  assert.equal(check(valid, { key: '' }).status, 1);
  const result = check(valid, { workflow: 'run: echo ${{ github.event.issue.title }}' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unsafe GitHub Context/);
});
