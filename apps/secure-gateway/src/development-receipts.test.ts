import assert from 'node:assert/strict';
import fs, { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import type { AuditReceipt } from '@fidusgate/core-types';
import {
  generateKeyPair,
  hashReceipt,
  verifyAuditChain,
  verifyReceipt,
} from '@fidusgate/crypto-utils';
import {
  createDevelopmentReceiptSeeds,
  isLegacyDevelopmentReceiptSeed,
} from './development-receipts';

import { gatewaySignerPath, initializeGatewaySigner, readGatewaySigner } from './gateway-signer';

const environmentNames = [
  'NODE_ENV',
  'FIDUSGATE_RUNTIME',
  'DATABASE_URL',
  'AWS_KMS_KEY_ID',
  'AWS_ACCESS_KEY_ID',
  'GCP_KMS_KEY_RING',
  'GCP_KMS_KEY_NAME',
  'VAULT_ADDR',
  'VAULT_TOKEN',
  'KMS_KEY_ID',
] as const;
function withDevelopmentEnvironment(run: () => void): void {
  const prior = environmentNames.map((name) => [name, process.env[name]] as const);
  try {
    for (const name of environmentNames) delete process.env[name];
    process.env.NODE_ENV = 'test';
    run();
  } finally {
    for (const [name, value] of prior) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

function legacySeed(): AuditReceipt[] {
  const rows = [
    [
      'read_file',
      'allow',
      1,
      'Tier 1 low-risk file read auto-approved',
      'df20721389de78a2e10fc39c8942b0d07412ae89fd2b13c7809aef823101de83',
    ],
    [
      'write_file',
      'allow',
      2,
      'Tier 2 file modification in approved src/ directory allowed',
      'ab0721da8eefc89de2212bb456c071d0eef823ac89fd4321cde08fa110fc3a7d',
    ],
    [
      'execute_command',
      'deny',
      3,
      'Tier 3 command execution blocked: skill-creator requires explicit manual verification',
      '8839deff02c1abef23c10fc39de42b89f81d11ce0d2b93cfde09ab82eefcaefd',
    ],
  ] as const;
  return rows.map(([tool_name, decision, claimed_issuer_tier, reason, sig], index) => ({
    payload: {
      type: 'protectmcp:decision',
      tool_name,
      decision,
      policy_digest: 'sha256:8f413a9de010',
      issued_at: new Date(Date.UTC(2026, 5, 5, 10, index)).toISOString(),
      issuer_id: 'sb:issuer:de073ae64e43',
      reason,
      claimed_issuer_tier,
    },
    signature: { alg: 'EdDSA', kid: 'sb:issuer:de073ae64e43', sig },
  }));
}

test('development examples have genuine signatures and a newest-first chain', () =>
  withDevelopmentEnvironment(() => {
    const keys = generateKeyPair();
    const receipts = createDevelopmentReceiptSeeds(keys, Date.UTC(2026, 10, 14));
    assert.equal(receipts.length, 3);
    assert.equal(verifyAuditChain(receipts), true);
    assert.equal(receipts.at(-1)?.previousReceiptHash, '');
    for (const receipt of receipts) {
      assert.equal(verifyReceipt(receipt, keys.publicKeyHex), true);
      assert.equal(receipt.payload.type, 'fidusgate:development-example');
      assert.match(receipt.payload.reason || '', /Development seed:.*No tool was executed/);
    }
    assert.ok(receipts[0].payload.issued_at > receipts[1].payload.issued_at);
    assert.ok(receipts[1].payload.issued_at > receipts[2].payload.issued_at);
  }));

test('payload, signature, link, and order mutations are rejected by unchanged verifiers', () =>
  withDevelopmentEnvironment(() => {
    const keys = generateKeyPair();
    const original = createDevelopmentReceiptSeeds(keys);
    const mutate = (change: (receipts: AuditReceipt[]) => void) => {
      const receipts = structuredClone(original);
      change(receipts);
      assert.equal(verifyAuditChain(receipts), false);
      return receipts;
    };
    const payload = mutate((receipts) => {
      receipts[0].payload.decision = 'allow';
    });
    assert.equal(verifyReceipt(payload[0], keys.publicKeyHex), false);
    const signature = mutate((receipts) => {
      receipts[0].signature.sig = '00'.repeat(64);
    });
    assert.equal(verifyReceipt(signature[0], keys.publicKeyHex), false);
    mutate((receipts) => {
      receipts[0].previousReceiptHash = '00'.repeat(32);
    });
    mutate((receipts) => receipts.reverse());
  }));

test('recomputing a chain hash cannot make a forged payload signature valid', () =>
  withDevelopmentEnvironment(() => {
    const keys = generateKeyPair();
    const receipts = createDevelopmentReceiptSeeds(keys);
    receipts[0].payload.decision = 'allow';
    const head = receipts[0];
    head.receiptHash = hashReceipt({
      payload: head.payload,
      signature: head.signature,
      previousReceiptHash: head.previousReceiptHash,
    });
    assert.equal(verifyAuditChain(receipts), true);
    assert.equal(verifyReceipt(head, keys.publicKeyHex), false);
  }));

test('seed generation rejects a mismatched trusted public key', () =>
  withDevelopmentEnvironment(() => {
    const signing = generateKeyPair();
    const different = generateKeyPair();
    assert.throws(
      () => createDevelopmentReceiptSeeds({ ...signing, publicKeyHex: different.publicKeyHex }),
      /did not pass signature and chain verification/,
    );
  }));

test('production and configured PostgreSQL cannot generate development seeds', () =>
  withDevelopmentEnvironment(() => {
    const keys = generateKeyPair();
    for (const [name, value] of [
      ['NODE_ENV', 'production'],
      ['FIDUSGATE_RUNTIME', 'production'],
      ['DATABASE_URL', 'postgresql://localhost/example'],
    ] as const) {
      process.env[name] = value;
      assert.throws(
        () => createDevelopmentReceiptSeeds(keys),
        /disabled for production and PostgreSQL/,
      );
      delete process.env[name];
    }
  }));

test('legacy matching permits valid generated timestamps but no altered or extra evidence', () => {
  assert.equal(isLegacyDevelopmentReceiptSeed(legacySeed()), true);
  const cases: unknown[] = [
    null,
    {},
    [],
    legacySeed().slice(1),
    [...legacySeed(), legacySeed()[0]],
    legacySeed().reverse(),
  ];
  const invalidDate = legacySeed();
  invalidDate[0].payload.issued_at = 'invalid';
  cases.push(invalidDate);
  const changedReason = legacySeed();
  changedReason[0].payload.reason = 'Changed by a user';
  cases.push(changedReason);
  const changedSig = legacySeed();
  changedSig[0].signature.sig = '00';
  cases.push(changedSig);
  const extra = legacySeed().map((receipt) => ({ ...receipt, receiptHash: 'unexpected' }));
  cases.push(extra);
  const addedPayload = legacySeed().map((receipt) => ({
    ...receipt,
    payload: { ...receipt.payload, args: { path: 'user.txt' } },
  }));
  cases.push(addedPayload);
  for (const value of cases) assert.equal(isLegacyDevelopmentReceiptSeed(value), false);
});

test('only startup provisions a private, checkout-specific signer', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'gateway-signer-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'one.json');
  assert.equal(readGatewaySigner({}, file), null);
  const first = initializeGatewaySigner({}, file);
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o077, 0);
  assert.deepEqual(initializeGatewaySigner({}, file), first);
  const other = initializeGatewaySigner({}, join(directory, 'two.json'));
  assert.notEqual(other.publicKeyHex, first.publicKeyHex);
  assert.throws(() => initializeGatewaySigner({ NODE_ENV: 'production' }, file), /Production/);
  assert.throws(() => readGatewaySigner({ MASTER_PRIVATE_KEY_HEX: first.privateKeyHex }, file));
  assert.throws(
    () =>
      readGatewaySigner(
        {
          MASTER_PRIVATE_KEY_HEX: first.privateKeyHex,
          MASTER_PUBLIC_KEY_HEX: other.publicKeyHex,
        },
        file,
      ),
    /does not match/,
  );
  assert.deepEqual(
    readGatewaySigner(
      {
        MASTER_PRIVATE_KEY_HEX: other.privateKeyHex,
        MASTER_PUBLIC_KEY_HEX: other.publicKeyHex,
      },
      file,
    ),
    other,
  );
  assert.deepEqual(readGatewaySigner({}, file), first);
});

test('signer refuses live and dangling symbolic links and non-regular caches', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'gateway-links-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const target = join(directory, 'target.json');
  const signer = initializeGatewaySigner({}, target);
  for (const name of ['live', 'dangling']) {
    const file = join(directory, name);
    const link = name === 'live' ? target : join(directory, 'missing.json');
    fs.symlinkSync(link, file);
    assert.throws(() => initializeGatewaySigner({}, file), /symbolic link/);
    assert.equal(fs.readlinkSync(file), link);
  }
  assert.equal(readGatewaySigner({}, target)?.publicKeyHex, signer.publicKeyHex);
  assert.throws(() => readGatewaySigner({}, directory), /regular file/);
});

test('signer reads the opened file even when its name is replaced before the read', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'gateway-swap-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'cache.json');
  const replacement = join(directory, 'replacement.json');
  const original = initializeGatewaySigner({}, file);
  initializeGatewaySigner({}, replacement);
  const read = fs.readFileSync;
  let opened: number | undefined;
  const hook = t.mock.method(
    fs,
    'readFileSync',
    (source: string | number, encoding: BufferEncoding) => {
      if (typeof source === 'number') opened = source;
      fs.renameSync(file, join(directory, 'preserved.json'));
      fs.symlinkSync(replacement, file);
      return read(source, encoding);
    },
  );
  const loaded = readGatewaySigner({}, file);
  hook.mock.restore();
  assert.equal(loaded?.publicKeyHex, original.publicKeyHex);
  assert.equal(fs.readlinkSync(file), replacement);
  assert.ok(typeof opened === 'number');
  const descriptor = opened;
  assert.throws(() => fs.fstatSync(descriptor), { code: 'EBADF' });
});

test('rejects retired and damaged caches without replacing them', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'gateway-retired-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const file = join(directory, 'existing.json');
  // Only the public SPKI from the retired template is retained here.
  const publicKeyHex =
    '302a300506032b65700321003824d129f64b418fb3a52c46e86df6c48f7ff08dd0e9cbef60a552240368f5d2';
  const { privateKeyHex } = generateKeyPair();
  const record = JSON.stringify({ publicKeyHex, privateKeyHex });
  writeFileSync(file, record, { mode: 0o600 });
  assert.throws(() => initializeGatewaySigner({}, file), /retired/);
  assert.throws(
    () =>
      readGatewaySigner(
        {
          MASTER_PUBLIC_KEY_HEX: publicKeyHex.toUpperCase(),
          MASTER_PRIVATE_KEY_HEX: privateKeyHex,
        },
        file,
      ),
    /retired/,
  );
  assert.equal(readFileSync(file, 'utf8'), record);
  writeFileSync(file, 'malformed cache');
  assert.throws(() => initializeGatewaySigner({}, file), /file is malformed/);
  assert.equal(readFileSync(file, 'utf8'), 'malformed cache');
});

test('root and workspace commands resolve the same database signer', () => {
  const previous = process.cwd();
  const root = resolve(__dirname, '../../..');
  const expected = join(root, 'packages/database/data/test-keys.json');
  try {
    for (const cwd of [root, join(root, 'apps/secure-gateway')]) {
      process.chdir(cwd);
      assert.equal(gatewaySignerPath(), expected);
    }
  } finally {
    process.chdir(previous);
  }
});
