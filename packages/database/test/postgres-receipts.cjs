const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { PrismaClient } = require('@prisma/client');
const { generateKeyPair, createAttestedSession, LocalKMSProvider } = require('@fidusgate/crypto-utils');
const { FidusGateDatabase } = require('../dist');

test('PostgreSQL migration preserves legacy rows and verifies concurrent signed appends', async t => {
  assert.ok(process.env.FIDUSGATE_TEST_POSTGRES_URL, 'Set a disposable FIDUSGATE_TEST_POSTGRES_URL');
  const dbUrl = new URL(process.env.FIDUSGATE_TEST_POSTGRES_URL);
  const schema = 'receipt_test_' + randomUUID().replaceAll('-', '');
  dbUrl.searchParams.set('schema', schema);
  process.env.DATABASE_URL = dbUrl.toString();
  process.env.FIDUSGATE_RUNTIME = 'production';
  const fixture = mkdtempSync(path.join(tmpdir(), 'fidusgate-migration-'));
  const prismaDir = path.resolve(__dirname, '../prisma');
  const cli = path.resolve(__dirname, '../../../node_modules/prisma/build/index.js');
  const db = new FidusGateDatabase();
  const client = db.getPrisma();
  const second = new FidusGateDatabase();
  const admin = new PrismaClient({ datasourceUrl: process.env.FIDUSGATE_TEST_POSTGRES_URL });
  t.after(async () => {
    await Promise.all([client.$disconnect(), second.getPrisma().$disconnect()]);
    // The schema identifier is a locally generated UUID, never caller-supplied.
    await admin.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
    await admin.$disconnect();
    rmSync(fixture, { recursive: true, force: true });
  });
  function deploy(dir) {
    execFileSync(process.execPath, [cli, 'migrate', 'deploy', '--schema', path.join(dir, 'schema.prisma')], { stdio: 'pipe' });
  }
  cpSync(prismaDir, fixture, { recursive: true, filter: src => !src.endsWith('20261209000000_receipt_chain_segment') });
  deploy(fixture);
  await client.$executeRaw`INSERT INTO "AuditReceipt" (id, tool_name, decision, policy_digest, issuer_id, signature_sig)
    VALUES ('legacy', 'old', 'allow', 'old-digest', 'old-issuer', 'old-signature')`;
  const [before] = await client.$queryRaw`SELECT to_jsonb(r) AS original FROM "AuditReceipt" r WHERE id = 'legacy'`;
  deploy(prismaDir);
  const [after] = await client.$queryRaw`SELECT to_jsonb(r) AS migrated FROM "AuditReceipt" r WHERE id = 'legacy'`;
  for (const [column, value] of Object.entries(before.original)) assert.deepEqual(after.migrated[column], value);
  assert.equal(after.migrated.chainPosition, null);
  assert.equal(after.migrated.hashInput, null);
  assert.deepEqual(await db.verifyReceiptChain(), { status: 'unverifiable', valid: false, count: 1, legacyCount: 1, segmentCount: 0, segmentValid: true });

  const key = generateKeyPair();
  const signer = new LocalKMSProvider();
  const session = createAttestedSession(key.privateKeyHex, key.publicKeyHex, 'issuer', 600);
  const receipts = Array.from({ length: 8 }, (_, i) => signer.signPayload({
    args: { z: 'first', a: [0, i] }, actualTokensInput: 0, claimed_issuer_tier: 0,
    tool_name: 'case-' + i, type: 'protectmcp:decision', decision: 'allow', policy_digest: 'digest',
    issued_at: i === 0 ? '2050-12-01T12:34:56+00:00' : '2001-01-01T00:00:00Z', issuer_id: 'issuer',
  }, key.privateKeyHex, 'different-key-id'));
  const attested = signer.signPayload(receipts[0].payload, session.sessionKeyPair.privateKeyHex, 'issuer');
  receipts[0] = { payload: attested.payload, signature: { ...attested.signature, attestation: session.attestationCert } };
  // Force the far-future timestamp into position 1; concurrently append equal, older timestamps.
  const firstHash = await db.addAuditReceipt(receipts[0]);
  const laterHashes = await Promise.all(receipts.slice(1).map((r, i) => (i % 2 ? db : second).addAuditReceipt(r)));
  const listed = await db.getAuditReceipts();
  assert.equal(listed.at(-1).chainEvidence, 'unverifiable');
  assert.equal(listed.at(-2).receiptHash, firstHash);
  assert.equal(listed.at(-2).previousReceiptHash, '');
  for (const [i, hash] of [firstHash, ...laterHashes].entries()) {
    const persisted = listed.find(r => r.receiptHash === hash);
    assert.deepEqual(persisted.payload, receipts[i].payload);
    assert.deepEqual(persisted.signature, receipts[i].signature);
    assert.ok(signer.verifyReceipt(persisted, key.publicKeyHex));
  }
  const mixed = await db.verifyReceiptChain();
  assert.deepEqual(mixed, { status: 'unverifiable', valid: false, count: 9, legacyCount: 1, segmentCount: 8, segmentValid: true });
  await client.auditReceipt.update({ where: { chainPosition: 1n }, data: { previousReceiptHash: 'inconsistent' } });
  assert.equal((await db.verifyReceiptChain()).status, 'invalid');
  await client.auditReceipt.update({ where: { chainPosition: 1n }, data: { previousReceiptHash: '' } });
  await client.auditReceipt.delete({ where: { id: 'legacy' } });
  assert.equal((await db.verifyReceiptChain()).status, 'verified');
  const row = await client.auditReceipt.findUniqueOrThrow({ where: { chainPosition: 3n } });
  await client.auditReceipt.update({ where: { id: row.id }, data: { hashInput: row.hashInput + ' ' } });
  assert.equal((await db.verifyReceiptChain()).status, 'invalid');
  await client.auditReceipt.update({ where: { id: row.id }, data: { hashInput: row.hashInput } });
  assert.equal((await db.verifyReceiptChain()).status, 'verified');
  await client.auditReceipt.update({ where: { id: row.id }, data: { tool_name: 'inconsistent-index' } });
  assert.equal((await db.verifyReceiptChain()).status, 'invalid');
  await client.auditReceipt.delete({ where: { id: row.id } });
  assert.equal((await db.verifyReceiptChain()).status, 'invalid');
  // A selected SQL backend must surface outages to both adapters.
  await client.$executeRaw`ALTER TABLE "AuditReceipt" RENAME TO "OfflineAuditReceipt"`;
  await assert.rejects(db.getAuditReceipts());
  await assert.rejects(db.addAuditReceipt(receipts[0]));
  await assert.rejects(db.verifyReceiptChain());
});

test('schema-provisioned PostgreSQL retains existing digest, links and enum fields', async t => {
  const dbUrl = new URL(process.env.FIDUSGATE_TEST_POSTGRES_URL);
  const schema = 'receipt_test_' + randomUUID().replaceAll('-', '');
  dbUrl.searchParams.set('schema', schema);
  process.env.DATABASE_URL = dbUrl.toString();
  process.env.FIDUSGATE_RUNTIME = 'production';
  const fixture = mkdtempSync(path.join(tmpdir(), 'fidusgate-previous-schema-'));
  const prismaDir = path.resolve(__dirname, '../prisma');
  const cli = path.resolve(__dirname, '../../../node_modules/prisma/build/index.js');
  const db = new FidusGateDatabase();
  const client = db.getPrisma();
  const admin = new PrismaClient({ datasourceUrl: process.env.FIDUSGATE_TEST_POSTGRES_URL });
  t.after(async () => {
    await client.$disconnect();
    await admin.$executeRawUnsafe('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
    await admin.$disconnect();
    rmSync(fixture, { recursive: true, force: true });
  });
  // Recreate the preceding model with both evidence columns absent.
  const oldSchema = readFileSync(path.join(prismaDir, 'schema.prisma'), 'utf8').replace(/^  (?:chainPosition|hashInput) .*\n/gm, '');
  const schemaPath = path.join(fixture, 'schema.prisma');
  writeFileSync(schemaPath, oldSchema);
  execFileSync(process.execPath, [cli, 'db', 'push', '--skip-generate', '--schema', schemaPath]);
  await client.$executeRaw`INSERT INTO "AuditReceipt" (id, tool_name, decision, policy_digest, issuer_id, signature_sig, "receiptHash", "previousReceiptHash", "actualTokensInput")
    VALUES ('prior', 'old', 'deny', 'old', 'issuer', 'sig', 'historic-digest', 'historic-link', 0)`;
  const migration = path.join(prismaDir, 'migrations/20261209000000_receipt_chain_segment/migration.sql');
  execFileSync(process.execPath, [cli, 'db', 'execute', '--schema', schemaPath, '--file', migration]);
  const prior = await client.auditReceipt.findUniqueOrThrow({ where: { id: 'prior' } });
  assert.equal(prior.receiptHash, 'historic-digest');
  assert.equal(prior.previousReceiptHash, 'historic-link');
  assert.equal(prior.actualTokensInput, 0);
  assert.equal(prior.chainPosition, null);
  assert.equal(prior.hashInput, null);
  const signer = new LocalKMSProvider();
  const key = generateKeyPair();
  const signed = signer.signPayload({ type: 'decision', tool_name: 'new', decision: 'allow', policy_digest: 'd',
    issuer_id: 'issuer', issued_at: '2026-01-01T00:00:00.000Z' }, key.privateKeyHex, 'key');
  const written = await db.addAuditReceipt(signed);
  assert.equal((await db.getAuditReceipts())[0].receiptHash, written);
  assert.deepEqual(await db.verifyReceiptChain(), { status: 'unverifiable', valid: false, count: 2, legacyCount: 1, segmentCount: 1, segmentValid: true });
});
