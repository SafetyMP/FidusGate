import test from 'node:test';
import assert from 'node:assert';
import crypto from 'node:crypto';
import childProcess from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  AwsKMSProvider,
  createAttestedSession,
  generateKeyPair,
  LocalKMSProvider,
  signPayload,
  VaultKMSProvider,
  verifyAuditChain,
  verifyReceipt,
} from './index';
import { AuditReceiptPayload } from '@fidusgate/core-types';

test('Ed25519 Public-Key Cryptography Tests', async (t) => {
  
  await t.test('Successful sign-and-verify cycle with valid keypair', () => {
    const keys = generateKeyPair();
    assert.ok(keys.publicKeyHex, 'Public key hex should be generated');
    assert.ok(keys.privateKeyHex, 'Private key hex should be generated');

    const payload: AuditReceiptPayload = {
      type: 'protectmcp:decision',
      tool_name: 'read_file',
      decision: 'allow',
      policy_digest: 'sha256:8f413a9de010',
      issued_at: new Date().toISOString(),
      issuer_id: 'sb:issuer:test'
    };

    const receipt = signPayload(payload, keys.privateKeyHex, 'sb:issuer:test');
    assert.strictEqual(receipt.payload.tool_name, 'read_file');
    assert.strictEqual(receipt.signature.kid, 'sb:issuer:test');
    assert.ok(receipt.signature.sig, 'Signature string should exist');

    const isValid = verifyReceipt(receipt, keys.publicKeyHex);
    assert.strictEqual(isValid, true, 'Valid signature should be successfully verified');
  });

  await t.test('Reject verification when payload attributes are tampered', () => {
    const keys = generateKeyPair();
    const payload: AuditReceiptPayload = {
      type: 'protectmcp:decision',
      tool_name: 'read_file',
      decision: 'allow',
      policy_digest: 'sha256:8f413a9de010',
      issued_at: new Date().toISOString(),
      issuer_id: 'sb:issuer:test'
    };

    const receipt = signPayload(payload, keys.privateKeyHex, 'sb:issuer:test');
    
    // Attempted tampering: changing decision from 'allow' to 'deny'
    const tamperedReceipt = {
      ...receipt,
      payload: {
        ...receipt.payload,
        decision: 'deny' as const
      }
    };

    const isValid = verifyReceipt(tamperedReceipt, keys.publicKeyHex);
    assert.strictEqual(isValid, false, 'Verification must reject a tampered payload attributes block');
  });

  await t.test('Reject verification when signature is corrupted', () => {
    const keys = generateKeyPair();
    const payload: AuditReceiptPayload = {
      type: 'protectmcp:decision',
      tool_name: 'read_file',
      decision: 'allow',
      policy_digest: 'sha256:8f413a9de010',
      issued_at: new Date().toISOString(),
      issuer_id: 'sb:issuer:test'
    };

    const receipt = signPayload(payload, keys.privateKeyHex, 'sb:issuer:test');
    
    // Attempted tampering: corrupting the signature string
    const corruptReceipt = {
      ...receipt,
      signature: {
        ...receipt.signature,
        sig: receipt.signature.sig[0] === '0' ? '1' + receipt.signature.sig.slice(1) : '0' + receipt.signature.sig.slice(1)
      }
    };

    const isValid = verifyReceipt(corruptReceipt, keys.publicKeyHex);
    assert.strictEqual(isValid, false, 'Verification must reject a corrupted signature hex sequence');
  });

  await t.test('Reject verification when verifying with a mismatched public key', () => {
    const keysA = generateKeyPair();
    const keysB = generateKeyPair();
    
    const payload: AuditReceiptPayload = {
      type: 'protectmcp:decision',
      tool_name: 'read_file',
      decision: 'allow',
      policy_digest: 'sha256:8f413a9de010',
      issued_at: new Date().toISOString(),
      issuer_id: 'sb:issuer:test'
    };

    // Sign with private key A
    const receipt = signPayload(payload, keysA.privateKeyHex, 'sb:issuer:test');
    
    // Verify with public key B (mismatched)
    const isValid = verifyReceipt(receipt, keysB.publicKeyHex);
    assert.strictEqual(isValid, false, 'Verification must fail when using a public key mismatched from the private signer key');
  });

  await t.test('Gracefully handle and reject entirely corrupt/malformed signature string formats', () => {
    const keys = generateKeyPair();
    const payload: AuditReceiptPayload = {
      type: 'protectmcp:decision',
      tool_name: 'read_file',
      decision: 'allow',
      policy_digest: 'sha256:8f413a9de010',
      issued_at: new Date().toISOString(),
      issuer_id: 'sb:issuer:test'
    };

    const receipt = signPayload(payload, keys.privateKeyHex, 'sb:issuer:test');
    
    // Attempted tampering: passing non-hex / malformed signatures
    const malformedReceipt = {
      ...receipt,
      signature: {
        ...receipt.signature,
        sig: 'completely-invalid-non-hex-signature-string-here'
      }
    };

    const isValid = verifyReceipt(malformedReceipt, keys.publicKeyHex);
    assert.strictEqual(isValid, false, 'Verification must gracefully catch format conversion errors and return false');
  });

  await t.test('Successful attested ephemeral session key sign-and-verify cycle', () => {
    const masterKeys = generateKeyPair();
    const issuerId = 'sb:issuer:test-identity';
    
    // 1. Create attested session (signs the ephemeral key with the master private key)
    const session = createAttestedSession(
      masterKeys.privateKeyHex,
      masterKeys.publicKeyHex,
      issuerId,
      3600 // 1 hour expiry
    );
    
    assert.ok(session.sessionKeyPair.publicKeyHex, 'Session key should exist');
    assert.ok(session.attestationCert.attestationSignature, 'Attestation signature should exist');
    assert.strictEqual(session.attestationCert.issuerId, issuerId);

    const payload: AuditReceiptPayload = {
      type: 'protectmcp:decision',
      tool_name: 'execute_command',
      decision: 'allow',
      policy_digest: 'sha256:8f413a9de010',
      issued_at: new Date().toISOString(),
      issuer_id: issuerId
    };

    // 2. Sign the payload using the ephemeral session key
    const localReceipt = signPayload(payload, session.sessionKeyPair.privateKeyHex, issuerId);
    
    // Attach the attestation certificate to the signature
    const attestedReceipt = {
      ...localReceipt,
      signature: {
        ...localReceipt.signature,
        attestation: session.attestationCert
      }
    };

    // 3. Verify the receipt using FidusGate's master root public key
    const isValid = verifyReceipt(attestedReceipt, masterKeys.publicKeyHex);
    assert.strictEqual(isValid, true, 'Attested receipt should be successfully verified via master root public key');

    // 4. Reject if attestation certificate signature is tampered
    const origSig = attestedReceipt.signature.attestation.attestationSignature;
    const lastNibble = origSig.slice(-1);
    const flippedNibble = lastNibble === 'a' ? 'b' : 'a';
    const tamperedAttestationReceipt = {
      ...attestedReceipt,
      signature: {
        ...attestedReceipt.signature,
        attestation: {
          ...attestedReceipt.signature.attestation,
          attestationSignature: origSig.slice(0, -1) + flippedNibble
        }
      }
    };
    const isTamperedAttestationValid = verifyReceipt(tamperedAttestationReceipt, masterKeys.publicKeyHex);
    assert.strictEqual(isTamperedAttestationValid, false, 'Should reject receipt if attestation certificate signature is tampered');

    // 5. Reject if receipt payload is tampered
    const tamperedPayloadReceipt = {
      ...attestedReceipt,
      payload: {
        ...attestedReceipt.payload,
        decision: 'deny' as const
      }
    };
    const isTamperedPayloadValid = verifyReceipt(tamperedPayloadReceipt, masterKeys.publicKeyHex);
    assert.strictEqual(isTamperedPayloadValid, false, 'Should reject receipt if payload is tampered');
  });

  await t.test('VaultKMSProvider signing and fallback', () => {
    const keys = generateKeyPair();
    const payload: AuditReceiptPayload = {
      type: 'protectmcp:decision',
      tool_name: 'read_file',
      decision: 'allow',
      policy_digest: 'sha256:8f413a9de010',
      issued_at: new Date().toISOString(),
      issuer_id: 'sb:issuer:test'
    };

    // Trigger Vault path by setting process.env
    process.env.VAULT_ADDR = 'http://mock-vault:8200';
    process.env.VAULT_TOKEN = 'mock-token';
    process.env.KMS_KEY_ID = 'mock-key';

    // The signPayload should run, catch connection error (since host is mock), and fallback to local signing
    const receipt = signPayload(payload, keys.privateKeyHex, 'sb:issuer:test');
    assert.strictEqual(receipt.payload.tool_name, 'read_file');
    assert.ok(receipt.signature.sig);

    // Verify receipt should also fallback to local offline verify
    const isValid = verifyReceipt(receipt, keys.publicKeyHex);
    assert.strictEqual(isValid, true, 'Verification fallback should succeed');

    // Clean up
    delete process.env.VAULT_ADDR;
    delete process.env.VAULT_TOKEN;
    delete process.env.KMS_KEY_ID;
  });

  await t.test('GcpKMSProvider signing and fallback', (subtest) => {
    subtest.mock.method(childProcess, 'execFileSync', () => { throw new Error('offline'); });
    const keys = generateKeyPair();
    const payload: AuditReceiptPayload = {
      type: 'protectmcp:decision',
      tool_name: 'read_file',
      decision: 'allow',
      policy_digest: 'sha256:8f413a9de010',
      issued_at: new Date().toISOString(),
      issuer_id: 'sb:issuer:test'
    };

    process.env.GCP_PROJECT_ID = 'mock-project';
    process.env.GCP_KMS_KEY_NAME = 'mock-key';

    const receipt = signPayload(payload, keys.privateKeyHex, 'sb:issuer:test');
    assert.strictEqual(receipt.payload.tool_name, 'read_file');
    assert.ok(receipt.signature.sig);

    const isValid = verifyReceipt(receipt, keys.publicKeyHex);
    assert.strictEqual(isValid, true, 'Verification fallback should succeed');

    delete process.env.GCP_PROJECT_ID;
    delete process.env.GCP_KMS_KEY_NAME;
  });

  await t.test('AWS selection refuses remote and local signing and verification', (subtest) => {
    const original = process.env;
    subtest.after(() => { process.env = original; });
    const requests = subtest.mock.method(childProcess, 'execFileSync', () =>
      JSON.stringify({ Signature: 'synthetic', SignatureValid: true }),
    );
    const keys = generateKeyPair();
    const payload: AuditReceiptPayload = {
      type: 'protectmcp:decision',
      tool_name: 'read_file',
      decision: 'allow',
      policy_digest: 'sha256:8f413a9de010',
      issued_at: new Date().toISOString(),
      issuer_id: 'sb:issuer:test'
    };

    const local = new LocalKMSProvider();
    const receipt = local.signPayload(payload, keys.privateKeyHex, payload.issuer_id);
    assert.equal(local.verifyReceipt(receipt, keys.publicKeyHex), true);
    const session = createAttestedSession(keys.privateKeyHex, keys.publicKeyHex, payload.issuer_id);
    const signed = local.signPayload(payload, session.sessionKeyPair.privateKeyHex, payload.issuer_id);
    const attested = {
      ...signed,
      signature: { ...signed.signature, attestation: session.attestationCert },
    };
    assert.equal(local.verifyReceipt(attested, keys.publicKeyHex), true);

    for (const runtime of [
      { NODE_ENV: 'development' },
      { NODE_ENV: 'production' },
      { FIDUSGATE_RUNTIME: 'production', NODE_ENV: 'test' },
    ]) {
      for (const settings of [
        { AWS_KMS_KEY_ID: 'example', AWS_ACCESS_KEY_ID: 'synthetic', AWS_REGION: 'us-east-1' },
        { AWS_KMS_KEY_ID: 'example' },
        { AWS_ACCESS_KEY_ID: 'synthetic' },
        { KMS_PROVIDER: 'aws' },
        { KMS_PROVIDER: ' AWS ', GCP_KMS_KEY_NAME: 'fixture' },
      ]) {
        process.env = { ...runtime, ...settings };
        for (const provider of [new AwsKMSProvider(), { signPayload, verifyReceipt }]) {
          assert.throws(
            () => provider.signPayload(payload, keys.privateKeyHex, payload.issuer_id),
            /AWS KMS.*unsupported/,
          );
          assert.equal(provider.verifyReceipt(receipt, keys.publicKeyHex), false);
          assert.equal(provider.verifyReceipt(attested, keys.publicKeyHex), false);
        }
      }
    }
    assert.equal(requests.mock.callCount(), 0);
  });

  await t.test('Production denies missing KMS configuration', () => {
    const priorNodeEnv = process.env.NODE_ENV;
    const priorRuntime = process.env.FIDUSGATE_RUNTIME;
    const priorVaultAddr = process.env.VAULT_ADDR;
    const priorVaultToken = process.env.VAULT_TOKEN;
    const priorKmsKeyId = process.env.KMS_KEY_ID;
    const priorAwsKeyId = process.env.AWS_KMS_KEY_ID;
    const priorAwsRegion = process.env.AWS_REGION;
    const priorAwsAccessKey = process.env.AWS_ACCESS_KEY_ID;
    const priorGcpProject = process.env.GCP_PROJECT_ID;
    const priorGcpLocation = process.env.GCP_LOCATION;
    const priorGcpKeyRing = process.env.GCP_KMS_KEY_RING;
    const priorGcpKeyName = process.env.GCP_KMS_KEY_NAME;
    const priorGcpToken = process.env.GCP_ACCESS_TOKEN;
    const restore = (name: string, value: string | undefined) => {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    };

    try {
      process.env.NODE_ENV = 'production';
      delete process.env.FIDUSGATE_RUNTIME;
      delete process.env.VAULT_ADDR;
      delete process.env.VAULT_TOKEN;
      delete process.env.KMS_KEY_ID;
      delete process.env.AWS_KMS_KEY_ID;
      delete process.env.AWS_REGION;
      delete process.env.AWS_ACCESS_KEY_ID;
      delete process.env.GCP_PROJECT_ID;
      delete process.env.GCP_LOCATION;
      delete process.env.GCP_KMS_KEY_RING;
      delete process.env.GCP_KMS_KEY_NAME;
      delete process.env.GCP_ACCESS_TOKEN;

      const keys = generateKeyPair();
      assert.throws(
        () => signPayload({
          type: 'protectmcp:decision',
          tool_name: 'read_file',
          decision: 'allow',
          policy_digest: 'sha256:test',
          issued_at: new Date().toISOString(),
          issuer_id: 'sb:issuer:test'
        }, keys.privateKeyHex, 'sb:issuer:test'),
        /KMS provider is required in production/
      );
    } finally {
      restore('NODE_ENV', priorNodeEnv);
      restore('FIDUSGATE_RUNTIME', priorRuntime);
      restore('VAULT_ADDR', priorVaultAddr);
      restore('VAULT_TOKEN', priorVaultToken);
      restore('KMS_KEY_ID', priorKmsKeyId);
      restore('AWS_KMS_KEY_ID', priorAwsKeyId);
      restore('AWS_REGION', priorAwsRegion);
      restore('AWS_ACCESS_KEY_ID', priorAwsAccessKey);
      restore('GCP_PROJECT_ID', priorGcpProject);
      restore('GCP_LOCATION', priorGcpLocation);
      restore('GCP_KMS_KEY_RING', priorGcpKeyRing);
      restore('GCP_KMS_KEY_NAME', priorGcpKeyName);
      restore('GCP_ACCESS_TOKEN', priorGcpToken);
    }
  });

  await t.test('Receipt-chain verification rejects tampering', () => {
    const receipt: {
      payload: AuditReceiptPayload;
      signature: { alg: 'EdDSA'; kid: string; sig: string };
      previousReceiptHash: string;
      receiptHash: string;
    } = {
      payload: {
        type: 'protectmcp:decision',
        tool_name: 'read_file',
        decision: 'allow',
        policy_digest: 'sha256:test',
        issued_at: new Date().toISOString(),
        issuer_id: 'sb:issuer:test'
      },
      signature: { alg: 'EdDSA' as const, kid: 'sb:issuer:test', sig: 'signed' },
      previousReceiptHash: '',
      receiptHash: ''
    };
    receipt.receiptHash = crypto.createHash('sha256').update(JSON.stringify({
      payload: receipt.payload,
      signature: receipt.signature,
      previousReceiptHash: receipt.previousReceiptHash
    })).digest('hex');

    assert.strictEqual(verifyAuditChain([receipt]), true);
    receipt.payload.decision = 'deny';
    assert.strictEqual(verifyAuditChain([receipt]), false);
  });
});


test('KMS failures keep credentials out of arguments, environment and diagnostics', (t) => {
  const token = crypto.randomBytes(24).toString('hex');
  const before = { ...process.env };
  const calls: Array<{ args: string[]; input: string; env: Record<string, string> }> = [];
  t.mock.method(childProcess, 'execFileSync', (_file: string, args: string[], opts: { input: string; env: Record<string, string> }) => {
    calls.push({ args, input: opts.input, env: opts.env });
    throw new Error(token);
  });
  try {
    process.env.NODE_ENV = 'production';
    process.env.VAULT_ADDR = 'https://vault.example.test';
    process.env.VAULT_TOKEN = token;
    process.env.KMS_KEY_ID = 'example';
    const payload: AuditReceiptPayload = {
      type: 'protectmcp:decision', tool_name: 'read_file', decision: 'allow',
      policy_digest: 'sha256:test', issued_at: new Date().toISOString(), issuer_id: 'sb:issuer:test',
    };
    const sign = () => new VaultKMSProvider().signPayload(payload, generateKeyPair().privateKeyHex, 'example');
    assert.throws(sign, { message: 'Vault Transit signing failed' });
    assert.equal(calls.length, 1);
    assert.ok(calls[0].input.includes(token));
    assert.ok(!calls[0].args.join(' ').includes(token));
    assert.ok(!Object.values(calls[0].env).includes(token));
    process.env.VAULT_TOKEN = token + '\n';
    assert.throws(sign, { message: 'Vault Transit signing failed' });
    assert.equal(calls.length, 1);
  } finally {
    for (const key of ['NODE_ENV', 'VAULT_ADDR', 'VAULT_TOKEN', 'KMS_KEY_ID']) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
  }
});


test('tamper demo stays in memory and leaves the active signer and sample receipt intact', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'tamper-demo-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const script = join(root, 'scripts/demonstrate_tampering.js');
  const data = join(root, 'packages/database/data');
  mkdirSync(data, { recursive: true });
  cpSync(resolve(__dirname, '../../../scripts/demonstrate_tampering.js'), script);
  cpSync(__dirname, join(root, 'packages/crypto-utils/dist'), { recursive: true });
  const files = ['test-keys.json', 'single-receipt.json'].map(name => join(data, name));
  for (const file of files) writeFileSync(file, 'preserve');
  const output = childProcess.execFileSync(process.execPath, [script], { encoding: 'utf8', cwd: root, env: {} });
  assert.match(output, /Signature matches payload/);
  assert.match(output, /TAMPERED\/INVALID/);
  assert.doesNotMatch(output, /Private Key Hex/);
  for (const file of files) assert.equal(readFileSync(file, 'utf8'), 'preserve');
});

test('Vault requires explicit configuration and strict boolean verification', (t) => {
  const original = { ...process.env };
  const fields = ['VAULT_ADDR', 'VAULT_TOKEN', 'KMS_KEY_ID'] as const;
  const settings = {
    VAULT_ADDR: 'https://vault.example.test',
    VAULT_TOKEN: crypto.randomBytes(24).toString('hex'),
    KMS_KEY_ID: 'example',
  };
  t.after(() => {
    for (const field of ['NODE_ENV', ...fields]) {
      if (original[field] === undefined) delete process.env[field];
      else process.env[field] = original[field];
    }
  });
  let calls = 0;
  let valid: unknown = true;
  let signature: unknown = 'synthetic';
  t.mock.method(childProcess, 'execFileSync', () => {
    calls++;
    return JSON.stringify({ data: { valid, signature } });
  });
  const provider = new VaultKMSProvider();
  const payload: AuditReceiptPayload = {
    type: 'protectmcp:decision', tool_name: 'read_file', decision: 'allow',
    policy_digest: 'sha256:test', issued_at: new Date().toISOString(), issuer_id: 'sb:issuer:test',
  };
  const keys = generateKeyPair();
  const sign = () => provider.signPayload(payload, keys.privateKeyHex, 'example');
  Object.assign(process.env, settings);
  const receipt = sign();
  const verify = () => provider.verifyReceipt(receipt, keys.publicKeyHex);
  for (const runtime of ['development', 'production']) {
    process.env.NODE_ENV = runtime;
    for (const field of fields) {
      for (const missing of [undefined, '', '  ']) {
        Object.assign(process.env, settings);
        if (missing === undefined) delete process.env[field];
        else process.env[field] = missing;
        const prior = calls;
        assert.throws(sign, /Vault/);
        assert.equal(verify(), false);
        assert.equal(calls, prior);
      }
    }
    Object.assign(process.env, settings);
    for (valid of [false, 'false', 'true', 1, {}, null, undefined, true]) {
      assert.equal(verify(), valid === true);
    }
    for (signature of [true, {}, '  ', null]) assert.throws(sign, /Vault/);
    signature = 'synthetic';
  }
});
