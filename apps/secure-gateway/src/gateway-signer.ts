import { createHash, createPrivateKey, createPublicKey } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { generateKeyPair, type KeyPair } from '@fidusgate/crypto-utils';
import { type EnvLike, isProductionRuntime } from './production-profile';

// SHA-256 of the DER public key from the retired, publicly distributed development pair.
const RETIRED_FINGERPRINT = 'de2392348bc0c3f16022cc376129cb1e2c01837d48ff21ea4e5214b20cc7ea86';
// The database and signer must follow the same checkout, including npm workspace launches.
export function gatewaySignerPath(): string {
  return resolve(dirname(require.resolve('@fidusgate/database')), '..', 'data', 'test-keys.json');
}

const LEGACY_CACHE = resolve(__dirname, '..', 'packages/database/data/test-keys.json');

function validateSigner(value: unknown): KeyPair {
  if (!value || typeof value !== 'object' || !('publicKeyHex' in value) || !('privateKeyHex' in value)) {
    throw new Error('A complete existing gateway signing keypair is required.');
  }
  const { publicKeyHex, privateKeyHex } = value;
  if (typeof publicKeyHex !== 'string' || !/^[0-9a-f]{88}$/i.test(publicKeyHex) ||
      typeof privateKeyHex !== 'string' || !/^[0-9a-f]{96}$/i.test(privateKeyHex)) {
    throw new Error('Expected an Ed25519 gateway signing keypair in DER hex.');
  }
  const publicBytes = Buffer.from(publicKeyHex, 'hex');
  if (createHash('sha256').update(publicBytes).digest('hex') === RETIRED_FINGERPRINT) {
    throw new Error('The published development signer is retired. Preserve the store and follow docs/reference/development-receipt-seeds.md.');
  }
  const privateKey = createPrivateKey({ key: Buffer.from(privateKeyHex, 'hex'), format: 'der', type: 'pkcs8' });
  const derived = createPublicKey(privateKey).export({ format: 'der', type: 'spki' });
  if (privateKey.asymmetricKeyType !== 'ed25519' || !derived.equals(publicBytes)) {
    throw new Error('The gateway signing keypair does not match.');
  }
  return { publicKeyHex, privateKeyHex };
}

/** Return null only for a missing development cache. Never overwrite unreadable keys. */
export function readGatewaySigner(env: EnvLike = process.env, file = gatewaySignerPath()): KeyPair | null {
  if (env.MASTER_PRIVATE_KEY_HEX !== undefined || env.MASTER_PUBLIC_KEY_HEX !== undefined) {
    return validateSigner({ privateKeyHex: env.MASTER_PRIVATE_KEY_HEX, publicKeyHex: env.MASTER_PUBLIC_KEY_HEX });
  }
  if (isProductionRuntime(env)) throw new Error('Production cannot use a development signing key.');
  if (file === gatewaySignerPath() && lstatSync(LEGACY_CACHE, { throwIfNoEntry: false })) {
    throw new Error('A workspace-local signer needs review. See docs/reference/development-receipt-seeds.md.');
  }
  // Never fall back to a separate link check before opening the cache.
  if (!constants.O_NOFOLLOW || !constants.O_NONBLOCK) {
    throw new Error('This platform cannot safely open the development signer. Configure an explicit keypair.');
  }
  let descriptor: number;
  try {
    descriptor = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if (error instanceof Error && 'code' in error) {
      if (error.code === 'ENOENT') return null;
      if (error.code === 'ELOOP' || error.code === 'EMLINK') {
        throw new Error('The development signer must not be a symbolic link.');
      }
    }
    throw error;
  }
  let raw: string;
  try {
    if (!fstatSync(descriptor).isFile()) {
      throw new Error('The development signer must be a regular file.');
    }
    raw = readFileSync(descriptor, 'utf8');
  } finally {
    closeSync(descriptor);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // JSON.parse errors may quote key material.
    throw new Error('The development signing key file is malformed.');
  }
  return validateSigner(parsed);
}

/** Only gateway startup may provision a fresh local key. */
export function initializeGatewaySigner(env: EnvLike = process.env, file = gatewaySignerPath()): KeyPair {
  const existing = readGatewaySigner(env, file);
  if (existing) return existing;
  const keys = generateKeyPair();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(keys), { flag: 'wx', mode: 0o600 });
  return keys;
}
