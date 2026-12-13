import * as crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { AuditReceipt, AuditReceiptPayload } from '@fidusgate/core-types';

const SAFE_PRINCIPAL_PATTERN = /^[a-zA-Z0-9._@:/-]{1,256}$/;
const HEX_PATTERN = /^[0-9a-fA-F]{1,4096}$/;

export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.FIDUSGATE_RUNTIME === 'production';
}

function kmsConfigurationError(provider: string): Error {
  return new Error(`${provider} KMS configuration is required in production.`);
}

interface ValidatedAttestation {
  sessionPublicKey: string;
  issuerId: string;
  expiresAt: string;
  attestationSignature: string;
}

/**
 * Structural guard for signature.attestation to prevent user-controlled bypass
 * of the KMS provider verification path (CodeQL js/user-controlled-bypass).
 * Only attestations that match the expected shape enter the attested branch.
 */
function validateAttestation(candidate: unknown): ValidatedAttestation | null {
  if (!candidate || typeof candidate !== 'object') return null;
  const v = candidate as Record<string, unknown>;
  if (typeof v.sessionPublicKey !== 'string' || !HEX_PATTERN.test(v.sessionPublicKey)) return null;
  if (typeof v.issuerId !== 'string' || !SAFE_PRINCIPAL_PATTERN.test(v.issuerId)) return null;
  if (typeof v.expiresAt !== 'string' || Number.isNaN(Date.parse(v.expiresAt))) return null;
  if (typeof v.attestationSignature !== 'string' || !HEX_PATTERN.test(v.attestationSignature)) return null;
  return {
    sessionPublicKey: v.sessionPublicKey,
    issuerId: v.issuerId,
    expiresAt: v.expiresAt,
    attestationSignature: v.attestationSignature,
  };
}

export interface KeyPair {
  publicKeyHex: string;
  privateKeyHex: string;
}

export function generateKeyPair(): KeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return {
    publicKeyHex: publicKey.export({ type: 'spki', format: 'der' }).toString('hex'),
    privateKeyHex: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('hex')
  };
}

export function createAttestedSession(
  masterPrivateKeyHex: string,
  masterPublicKeyHex: string,
  issuerId: string,
  expiresInSeconds: number = 3600
) {
  const sessionKeyPair = generateKeyPair();
  const expiresAt = new Date(Date.now() + expiresInSeconds * 1000).toISOString();
  
  const attestationPayload = JSON.stringify({
    sessionPublicKey: sessionKeyPair.publicKeyHex,
    issuerId,
    expiresAt
  });
  
  const masterPrivateKey = crypto.createPrivateKey({
    key: Buffer.from(masterPrivateKeyHex, 'hex'),
    format: 'der',
    type: 'pkcs8'
  });
  const data = Buffer.from(attestationPayload);
  const attestationSignature = crypto.sign(null, data, masterPrivateKey).toString('hex');
  
  return {
    sessionKeyPair,
    attestationCert: {
      sessionPublicKey: sessionKeyPair.publicKeyHex,
      issuerId,
      expiresAt,
      attestationSignature
    }
  };
}

export function hashReceipt(payload: any): string {
  const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return crypto.createHash('sha256').update(data).digest('hex');
}

// ==========================================
// Recommendation #2: KMS Provider Abstraction
// ==========================================
export interface KMSProvider {
  signPayload(payload: AuditReceiptPayload, privateKeyHex: string, kid: string): AuditReceipt;
  verifyReceipt(receipt: AuditReceipt, publicKeyHex: string): boolean;
}

export class LocalKMSProvider implements KMSProvider {
  public signPayload(
    payload: AuditReceiptPayload,
    privateKeyHex: string,
    kid: string
  ): AuditReceipt {
    const privateKey = crypto.createPrivateKey({
      key: Buffer.from(privateKeyHex, 'hex'),
      format: 'der',
      type: 'pkcs8'
    });
    
    const data = Buffer.from(JSON.stringify(payload));
    const signatureBuffer = crypto.sign(null, data, privateKey);
    
    return {
      payload,
      signature: {
        alg: 'EdDSA',
        kid,
        sig: signatureBuffer.toString('hex')
      }
    };
  }

  public verifyReceipt(receipt: AuditReceipt, publicKeyHex: string): boolean {
    try {
      const attestation = validateAttestation(receipt.signature.attestation);

      if (attestation) {
        if (new Date(attestation.expiresAt).getTime() < Date.now()) {
          return false;
        }

        const rootPublicKey = crypto.createPublicKey({
          key: Buffer.from(publicKeyHex, 'hex'),
          format: 'der',
          type: 'spki'
        });
        const attestationPayload = JSON.stringify({
          sessionPublicKey: attestation.sessionPublicKey,
          issuerId: attestation.issuerId,
          expiresAt: attestation.expiresAt
        });
        const rootData = Buffer.from(attestationPayload);
        const rootSig = Buffer.from(attestation.attestationSignature, 'hex');
        const isAttestationValid = crypto.verify(null, rootData, rootPublicKey, rootSig);
        if (!isAttestationValid) {
          return false;
        }

        const sessionPublicKey = crypto.createPublicKey({
          key: Buffer.from(attestation.sessionPublicKey, 'hex'),
          format: 'der',
          type: 'spki'
        });
        const receiptData = Buffer.from(JSON.stringify(receipt.payload));
        const receiptSig = Buffer.from(receipt.signature.sig, 'hex');
        return crypto.verify(null, receiptData, sessionPublicKey, receiptSig);
      }

      // Standard non-attested master key verification
      const publicKey = crypto.createPublicKey({
        key: Buffer.from(publicKeyHex, 'hex'),
        format: 'der',
        type: 'spki'
      });
      
      const data = Buffer.from(JSON.stringify(receipt.payload));
      const signature = Buffer.from(receipt.signature.sig, 'hex');
      
      return crypto.verify(null, data, publicKey, signature);
    } catch (error) {
      return false;
    }
  }
}

// Only allow HTTPS or loopback HTTP URLs for KMS/HSM calls; refuse anything else so
// a compromised env var cannot smuggle arbitrary payloads via a bogus URL scheme.
function assertKmsUrl(target: string): void {
  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    throw new Error('Invalid KMS URL.');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash || /[\r\n]/.test(target)) {
    throw new Error('Invalid KMS endpoint.');
  }
  const isLoopback = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    throw new Error(`Rejected KMS URL scheme: ${parsed.protocol}`);
  }
}

// Pass credentials and request data on stdin. Neither process listings nor
// execFileSync command diagnostics should include authorization headers.
function requestKms(
  method: 'GET' | 'POST',
  target: string,
  headers: Record<string, string>,
  body?: unknown,
) {
  assertKmsUrl(target);
  const lines = Object.entries(headers).map(([name, value]) => {
    if (/[\r\n\0]/.test(value)) throw new Error('Invalid KMS header.');
    return `header = ${JSON.stringify(`${name}: ${value}`)}`;
  });
  if (body !== undefined) lines.push(`data-binary = ${JSON.stringify(JSON.stringify(body))}`);
  const output = execFileSync('curl', [
    '--disable', '--silent', '--fail', '--globoff', '--max-time', '30',
    '--request', method, '--config', '-', '--url', target,
  ], {
    encoding: 'utf8',
    input: lines.join('\n') + '\n',
    stdio: ['pipe', 'pipe', 'ignore'],
    env: { PATH: process.env.PATH },
  });
  return JSON.parse(output);
}

function vaultConfig() {
  const { VAULT_ADDR: address, VAULT_TOKEN: token, KMS_KEY_ID: keyId } = process.env;
  if (!address?.trim() || !token?.trim() || !keyId?.trim()) return null;
  return { address, token, keyId };
}

export class VaultKMSProvider implements KMSProvider {
  public signPayload(
    payload: AuditReceiptPayload,
    privateKeyHex: string,
    kid: string
  ): AuditReceipt {
    const config = vaultConfig();
    if (!config) throw new Error('Vault requires VAULT_ADDR, VAULT_TOKEN and KMS_KEY_ID.');
    let response;
    try {
      response = requestKms(
        'POST',
        `${config.address}/v1/transit/sign/${encodeURIComponent(config.keyId)}`,
        { 'X-Vault-Token': config.token, 'Content-Type': 'application/json' },
        { input: Buffer.from(JSON.stringify(payload)).toString('base64') }
      );
    } catch {
      if (isProductionRuntime()) throw new Error('Vault Transit signing failed');
      console.warn('Vault Transit unavailable. Using development signing keys.');
      return new LocalKMSProvider().signPayload(payload, privateKeyHex, kid);
    }

    const sig = response?.data?.signature;
    if (typeof sig !== 'string' || !sig.trim()) throw new Error('Vault returned an invalid signature.');
    return { payload, signature: { alg: 'EdDSA', kid, sig } };
  }

  public verifyReceipt(receipt: AuditReceipt, publicKeyHex: string): boolean {
    const config = vaultConfig();
    if (!config) return false;
    try {
      const response = requestKms(
        'POST',
        `${config.address}/v1/transit/verify/${encodeURIComponent(config.keyId)}`,
        { 'X-Vault-Token': config.token, 'Content-Type': 'application/json' },
        { input: Buffer.from(JSON.stringify(receipt.payload)).toString('base64'), signature: receipt.signature.sig }
      );
      return response?.data?.valid === true;
    } catch {
      if (isProductionRuntime()) return false;
      console.warn('Vault verification unavailable. Checking development signature locally.');
      return new LocalKMSProvider().verifyReceipt(receipt, publicKeyHex);
    }
  }
}

export class GcpKMSProvider implements KMSProvider {
  public signPayload(
    payload: AuditReceiptPayload,
    privateKeyHex: string,
    kid: string
  ): AuditReceipt {
    const projectId = process.env.GCP_PROJECT_ID || 'fidusgate-audit';
    const location = process.env.GCP_LOCATION || 'global';
    const keyRing = process.env.GCP_KMS_KEY_RING || 'fidusgate-keyring';
    const cryptoKey = process.env.GCP_KMS_KEY_NAME || 'fidusgate-key';
    const version = process.env.GCP_KMS_KEY_VERSION || '1';
    const accessToken = process.env.GCP_ACCESS_TOKEN;

    try {
      if (!accessToken?.trim()) throw new Error('Missing provider credentials.');
      const dataStr = JSON.stringify(payload);
      const sha256Base64 = crypto.createHash('sha256').update(dataStr).digest('base64');

      const url = `https://cloudkms.googleapis.com/v1/projects/${projectId}/locations/${location}/keyRings/${keyRing}/cryptoKeys/${cryptoKey}/cryptoKeyVersions/${version}:asymmetricSign`;
      const response = requestKms(
        'POST',
        url,
        { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        { digest: { sha256: sha256Base64 } }
      );

      const sig = response?.signature;
      if (typeof sig !== 'string' || !sig.trim()) {
        throw new Error(response?.error?.message || 'No signature returned from GCP KMS');
      }

      return {
        payload,
        signature: {
          alg: 'EdDSA',
          kid,
          sig
        }
      };
    } catch {
      if (isProductionRuntime()) {
        throw new Error('Google Cloud KMS signing failed');
      }
      console.warn('⚠️ GCP KMS sign failed. Falling back to local keys.');
      const local = new LocalKMSProvider();
      return local.signPayload(payload, privateKeyHex, kid);
    }
  }

  public verifyReceipt(receipt: AuditReceipt, publicKeyHex: string): boolean {
    const projectId = process.env.GCP_PROJECT_ID || 'fidusgate-audit';
    const location = process.env.GCP_LOCATION || 'global';
    const keyRing = process.env.GCP_KMS_KEY_RING || 'fidusgate-keyring';
    const cryptoKey = process.env.GCP_KMS_KEY_NAME || 'fidusgate-key';
    const version = process.env.GCP_KMS_KEY_VERSION || '1';
    const accessToken = process.env.GCP_ACCESS_TOKEN;

    try {
      if (!accessToken?.trim()) throw new Error('Missing provider credentials.');
      const url = `https://cloudkms.googleapis.com/v1/projects/${projectId}/locations/${location}/keyRings/${keyRing}/cryptoKeys/${cryptoKey}/cryptoKeyVersions/${version}/publicKey`;
      const response = requestKms(
        'GET',
        url,
        { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' }
      );

      const pem = response?.pem;
      if (!pem) {
        throw new Error(response?.error?.message || 'No public key returned from GCP KMS');
      }

      const verifier = crypto.createVerify('sha256');
      verifier.update(JSON.stringify(receipt.payload));
      return verifier.verify(pem, Buffer.from(receipt.signature.sig, 'base64'));
    } catch {
      if (isProductionRuntime()) {
        return false;
      }
      console.warn('⚠️ GCP KMS verification failed. Falling back to local offline check.');
      const local = new LocalKMSProvider();
      return local.verifyReceipt(receipt, publicKeyHex);
    }
  }
}

/**
 * Unsupported until an authenticated AWS implementation can produce receipts
 * compatible with the EdDSA contract. Retain the API for existing callers.
 */
export class AwsKMSProvider implements KMSProvider {
  public signPayload(_payload: AuditReceiptPayload, _privateKeyHex: string, _kid: string): AuditReceipt {
    throw new Error('AWS KMS is unsupported. Receipt signing is disabled.');
  }

  public verifyReceipt(_receipt: AuditReceipt, _publicKeyHex: string): boolean {
    return false;
  }
}

function awsKmsSelected(): boolean {
  return process.env.KMS_PROVIDER?.trim().toLowerCase() === 'aws'
    || Boolean(process.env.AWS_KMS_KEY_ID || process.env.AWS_ACCESS_KEY_ID);
}

// Dynamically resolve provider based on environment configurations
function getKMSProvider(): KMSProvider {
  if (awsKmsSelected()) return new AwsKMSProvider();
  if (process.env.GCP_KMS_KEY_RING || process.env.GCP_KMS_KEY_NAME) {
    if (isProductionRuntime() && (!process.env.GCP_PROJECT_ID || !process.env.GCP_LOCATION || !process.env.GCP_KMS_KEY_RING || !process.env.GCP_KMS_KEY_NAME || !process.env.GCP_ACCESS_TOKEN)) {
      throw kmsConfigurationError('Google Cloud');
    }
    return new GcpKMSProvider();
  }
  if (process.env.VAULT_ADDR || process.env.VAULT_TOKEN || process.env.KMS_KEY_ID) {
    if (isProductionRuntime() && (!process.env.VAULT_ADDR || !process.env.VAULT_TOKEN || !process.env.KMS_KEY_ID)) {
      throw kmsConfigurationError('Vault');
    }
    return new VaultKMSProvider();
  }
  if (isProductionRuntime()) {
    throw new Error('A KMS provider is required in production; local signing is disabled.');
  }
  return new LocalKMSProvider();
}

export function signPayload(
  payload: AuditReceiptPayload,
  privateKeyHex: string,
  kid: string
): AuditReceipt {
  return getKMSProvider().signPayload(payload, privateKeyHex, kid);
}

export function verifyReceipt(receipt: AuditReceipt, publicKeyHex: string): boolean {
  // Unsupported AWS selection must also deny the local attestation path.
  if (awsKmsSelected()) return false;
  // Only enter the attested/local verification branch when the attestation object
  // matches the expected shape. Prevents user-controlled bypass of the configured
  // KMS provider via a truthy but malformed attestation field (CodeQL js/user-controlled-bypass).
  if (validateAttestation(receipt.signature.attestation)) {
    const local = new LocalKMSProvider();
    return local.verifyReceipt(receipt, publicKeyHex);
  }
  return getKMSProvider().verifyReceipt(receipt, publicKeyHex);
}

export function verifyAuditChain(receipts: AuditReceipt[]): boolean {
  if (!receipts || receipts.length === 0) return true;
  for (let i = 0; i < receipts.length; i++) {
    const current = receipts[i];
    const prevHash = current.previousReceiptHash || '';
    
    const calculatedHash = crypto.createHash('sha256').update(JSON.stringify({
      payload: current.payload,
      signature: current.signature,
      previousReceiptHash: prevHash
    })).digest('hex');

    if (current.receiptHash !== calculatedHash) {
      console.warn(`[verifyAuditChain] Hash mismatch at index ${i}: stored ${current.receiptHash}, calculated ${calculatedHash}`);
      return false;
    }

    if (i < receipts.length - 1) {
      const next = receipts[i + 1];
      if (current.previousReceiptHash !== next.receiptHash) {
        console.warn(`[verifyAuditChain] Chain link broken: current.previousReceiptHash ${current.previousReceiptHash} !== next.receiptHash ${next.receiptHash}`);
        return false;
      }
    } else {
      if (current.previousReceiptHash !== '') {
        console.warn(`[verifyAuditChain] Oldest receipt has non-empty previousReceiptHash: ${current.previousReceiptHash}`);
        return false;
      }
    }
  }
  return true;
}

// ==========================================
// CLI Execution Handler (Offline verification/keygen)
// ==========================================
if (typeof require !== 'undefined' && require.main === module) {
  handleCli();
}

function handleCli() {
  const fs = require('fs');
  const path = require('path');
  const args = process.argv.slice(2);

  if (args[0] === '--move-enforcer') {
    try {
      console.log('Moving ebpf-enforcer.py to scripts/ebpf-enforcer.py...');
      const src = path.resolve(process.cwd(), 'packages/crypto-utils/src/ebpf-enforcer.py');
      const dest = path.resolve(process.cwd(), 'scripts/ebpf-enforcer.py');
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, fs.readFileSync(src));
      fs.chmodSync(dest, '755');
      if (fs.existsSync(src)) {
        fs.unlinkSync(src);
      }
      console.log('Successfully moved and set executable permissions on scripts/ebpf-enforcer.py!');
      process.exit(0);
    } catch (e: any) {
      console.error(e);
      process.exit(1);
    }
  }

  if (args[0] === '--verify' && args[1]) {
    try {
      const receiptPath = path.resolve(process.cwd(), args[1]);
      if (!fs.existsSync(receiptPath)) {
        console.error(`❌ Error: File not found at ${receiptPath}`);
        process.exit(1);
      }
      
      const receiptRaw = fs.readFileSync(receiptPath, 'utf8');
      const receipt = JSON.parse(receiptRaw) as AuditReceipt;
      
      let publicKeyHex = '';
      
      if (args[2] === '--key' && args[3]) {
        publicKeyHex = args[3];
      } else {
        const configPath = path.resolve(process.cwd(), 'protect-mcp.config.json');
        if (fs.existsSync(configPath)) {
          const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
          publicKeyHex = config.issuer.publicKey;
        }
      }
      
      if (!publicKeyHex) {
        console.error('❌ Error: Public key not specified and not found in protect-mcp.config.json.');
        process.exit(1);
      }
      
      const isValid = verifyReceipt(receipt, publicKeyHex);
      if (isValid) {
        console.log('✅ VALID RECEIPT: The cryptographic signature is mathematically valid.');
        console.log('🛡️  Verified Issuer ID:', receipt.signature.kid);
        console.log('🔧 Tool Evaluated     :', receipt.payload.tool_name);
        console.log('🛡️  Decision           :', receipt.payload.decision.toUpperCase());
        console.log('📝 Policy Digest      :', receipt.payload.policy_digest);
        if (receipt.payload.claimed_issuer_tier !== undefined) {
          console.log('🎖️  Issuer Tier        :', receipt.payload.claimed_issuer_tier);
        }
        console.log('⏰ Issued At          :', receipt.payload.issued_at);
        process.exit(0);
      } else {
        console.error('❌ INVALID RECEIPT: Signature verification failed!');
        process.exit(1);
      }
    } catch (err: any) {
      console.error('❌ Error running verification:', err.message);
      process.exit(1);
    }
  } else if (args[0] === '--generate-keys') {
    const keys = generateKeyPair();
    console.log('🔑 New Ed25519 Key Pair Generated:');
    console.log('--------------------------------------------------');
    console.log('Public Key (spki/der hex):');
    console.log(keys.publicKeyHex);
    console.log('--------------------------------------------------');
    console.log('Private Key (pkcs8/der hex):');
    console.log(keys.privateKeyHex);
    console.log('--------------------------------------------------');
    process.exit(0);
  } else {
    console.log('📖 FidusGate Cryptographic Utility CLI');
    console.log('Usage:');
    console.log('  node packages/crypto-utils/dist/index.js --verify <path_to_receipt_json> [--key <public_key_hex>]');
    console.log('  node packages/crypto-utils/dist/index.js --generate-keys');
    process.exit(0);
  }
}
