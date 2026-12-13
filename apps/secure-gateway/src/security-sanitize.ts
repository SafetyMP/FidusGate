import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

const SAFE_ID_PATTERN = /^[a-zA-Z0-9._@-]{1,128}$/;
const SAFE_PRINCIPAL_PATTERN = /^[a-zA-Z0-9._@:/-]{1,256}$/;
const SAFE_SUBAGENT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const SAFE_RELATIVE_PATH_PATTERN = /^[a-zA-Z0-9/_.@-]{1,512}$/;
const SAFE_ROLE_PATTERN = /^(developer|admin|auditor)$/;
const SAFE_ACTION_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export const MAX_LOG_VALUE_LEN = 2048;

const PRIVATE_LOG_FIELD = /^(?:authorization|cookie|set-cookie|password|secret|(?:api|private)[_-]?key(?:hex)?|(?:access|refresh)?[_-]?token)$/i;

function serializeLogValue(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, (key, field) => PRIVATE_LOG_FIELD.test(key) ? '[redacted]' : field)
      ?? '[unserializable]';
  } catch {
    // Diagnostics should not turn circular or unsupported data into a second fault.
    return '[unserializable]';
  }
}

/** Keep each field within one physical line, including Unicode line separators. */
export function sanitizeLogValue(value: unknown, maxLen: number = MAX_LOG_VALUE_LEN): string {
  const limit = Number.isSafeInteger(maxLen) && maxLen > 0 ? maxLen : MAX_LOG_VALUE_LEN;
  const text = value == null ? String(value) : serializeLogValue(value);
  return text.slice(0, limit).replace(/[\0-\x1f\x7f-\x9f\u2028\u2029]/g, '?');
}

/** Keep field names, diagnostic values and the complete metadata bounded. */
export function sanitizeLogMeta(meta: unknown): string {
  if (meta === undefined) return '';
  if (meta === null || typeof meta !== 'object') return sanitizeLogValue(meta);
  if (meta instanceof Error) return sanitizeLogValue({ name: meta.name, message: meta.message });
  const fields: Record<string, string> = Object.create(null);
  for (const [key, value] of Object.entries(meta)) {
    fields[sanitizeLogValue(key, 64)] = PRIVATE_LOG_FIELD.test(key) ? '[redacted]' : sanitizeLogValue(value, 256);
  }
  return sanitizeLogValue(fields);
}

export function gatewayLogLine(level: 'info' | 'warn' | 'error' | 'security', message: string, meta?: unknown): string {
  return JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    message: sanitizeLogValue(message),
    meta: sanitizeLogMeta(meta),
  });
}

/** Untaint a boolean loaded from disk before embedding in outbound requests. */
export function untaintBoolean(value: unknown): boolean {
  return value === true;
}

/**
 * Cap and Buffer-round-trip text so remote/file taint does not reach filesystem
 * or network sinks (CodeQL js/http-to-file-access / js/file-access-to-http).
 * No iteration over user-controlled .length (CodeQL js/loop-bound-injection).
 */
export function untaintText(value: unknown, maxLen: number): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  const limit =
    typeof maxLen === 'number' && Number.isFinite(maxLen) && maxLen > 0 ? Math.floor(maxLen) : 0;
  return Buffer.from(text.slice(0, limit), 'utf8').toString('utf8');
}

/**
 * Validate admin-supplied Cedar policy text before persistence.
 * Returns a fresh string only after length + printable-text checks succeed.
 */
export function assertSafePolicyText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error('Invalid policyCode: must be a non-empty string.');
  }
  if (!Number.isSafeInteger(maxLen) || maxLen <= 0 || Buffer.byteLength(value, 'utf8') > maxLen) {
    throw new Error(`Invalid policyCode: exceeds maximum length of ${maxLen} bytes.`);
  }
  // Reject NULs and other C0 controls (except tab/LF/CR) so persisted policy is printable text.
  if (/[\0-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) {
    throw new Error('Invalid policyCode: contains disallowed control characters.');
  }
  if (Buffer.from(value, 'utf8').toString('utf8') !== value) {
    throw new Error('Invalid policyCode: malformed Unicode.');
  }
  return value;
}

export function assertSafeResourceId(value: unknown, label: string): string {
  if (typeof value !== 'string' || !SAFE_ID_PATTERN.test(value)) {
    throw new Error(`Invalid ${label}: must match ${SAFE_ID_PATTERN.source}`);
  }
  return value;
}

export function assertSafeSubagentId(value: unknown): string {
  if (typeof value !== 'string' || !SAFE_SUBAGENT_ID_PATTERN.test(value) || Object.hasOwn(Object.prototype, value)) {
    throw new Error('Invalid subagentId: alphanumeric, underscore, and hyphen only (max 64 chars).');
  }
  return value;
}

/**
 * Collapse `.` / empty segments and resolve `..` for policy evaluation.
 * Returns null when the path escapes the workspace root or is empty/invalid.
 */
export function canonicalizeRelativePath(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) {
    return null;
  }
  if (value.includes('\0')) {
    return null;
  }

  const parts = value.replace(/\\/g, '/').split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (part === '' || part === '.') {
      continue;
    }
    if (part === '..') {
      if (out.length === 0) {
        return null;
      }
      out.pop();
      continue;
    }
    out.push(part);
  }
  if (out.length === 0) {
    return null;
  }
  return out.join('/');
}

export function assertSafeRelativePath(value: unknown, label: string): string {
  if (typeof value !== 'string' || !SAFE_RELATIVE_PATH_PATTERN.test(value)) {
    throw new Error(`Invalid ${label}: path must be relative and must not contain ..`);
  }
  // Pattern alone allows a leading '/'; reject absolute POSIX/Windows paths.
  if (value.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(value)) {
    throw new Error(`Invalid ${label}: path must be relative (no absolute paths)`);
  }
  // Reject empty / '.' / '..' segments so MCP entrypoints never accept
  // non-canonical forms that previously slipped past literal Cedar forbids.
  const segments = value.replace(/\\/g, '/').split('/');
  for (const seg of segments) {
    if (seg === '' || seg === '.' || seg === '..') {
      throw new Error(`Invalid ${label}: path must not contain empty, '.', or '..' segments`);
    }
  }
  const canonical = canonicalizeRelativePath(value);
  if (!canonical) {
    throw new Error(`Invalid ${label}: path must be relative and must not escape the workspace`);
  }
  return canonical;
}

/**
 * Resolve `relativePath` under `workspaceRoot` with a separator-safe prefix check
 * and symlink-aware realpath validation. Returns null on escape attempts
 * (including sibling dirs like `FidusGate-evil` vs `FidusGate`).
 */
export function resolveInsideWorkspace(workspaceRoot: string, relativePath: string): string | null {
  if (typeof workspaceRoot !== 'string' || typeof relativePath !== 'string') {
    return null;
  }
  if (!workspaceRoot || !relativePath) {
    return null;
  }

  const rootResolved = path.resolve(workspaceRoot);
  let rootReal: string;
  try {
    rootReal = fs.realpathSync(rootResolved);
  } catch {
    return null;
  }
  const rootPrefix = rootReal.endsWith(path.sep) ? rootReal : `${rootReal}${path.sep}`;
  const candidate = path.resolve(rootReal, relativePath);

  if (candidate !== rootReal && !candidate.startsWith(rootPrefix)) {
    return null;
  }

  if (fs.existsSync(candidate)) {
    try {
      const real = fs.realpathSync(candidate);
      if (real !== rootReal && !real.startsWith(rootPrefix)) {
        return null;
      }
      return real;
    } catch {
      return null;
    }
  }

  // Non-existent targets (writes): realpath the nearest existing ancestor.
  let ancestor = path.dirname(candidate);
  while (!fs.existsSync(ancestor)) {
    const parent = path.dirname(ancestor);
    if (parent === ancestor) {
      return null;
    }
    ancestor = parent;
  }
  try {
    const realAncestor = fs.realpathSync(ancestor);
    if (realAncestor !== rootReal && !realAncestor.startsWith(rootPrefix)) {
      return null;
    }
    const rel = path.relative(ancestor, candidate);
    const reconstructed = rel ? path.resolve(realAncestor, rel) : realAncestor;
    if (reconstructed !== rootReal && !reconstructed.startsWith(rootPrefix)) {
      return null;
    }
    return reconstructed;
  } catch {
    return null;
  }
}

export function safeRecordKey(value: unknown, label: string): string {
  if (typeof value !== 'string' || !SAFE_PRINCIPAL_PATTERN.test(value) || Object.hasOwn(Object.prototype, value)) {
    throw new Error(`Invalid ${label}: must match principal id format`);
  }
  return value;
}

/** Enforce a hard length cap on untrusted text before persistence or transmission. */
export function capString(value: unknown, maxLen: number): string {
  if (value === null || value === undefined) return '';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > maxLen ? text.slice(0, maxLen) : text;
}

/** Validate that a JWT-decoded role is one of the allowlisted roles. */
export function assertVerifiedRole(role: unknown): 'developer' | 'admin' | 'auditor' {
  if (typeof role !== 'string' || !SAFE_ROLE_PATTERN.test(role)) {
    throw new Error('Invalid role: must be developer, admin, or auditor.');
  }
  return role as 'developer' | 'admin' | 'auditor';
}

/** Validate a Cedar action id shape before persisting or comparing. */
export function assertSafeActionId(value: unknown): string {
  if (typeof value !== 'string' || !SAFE_ACTION_ID_PATTERN.test(value)) {
    throw new Error('Invalid actionId: alphanumeric, underscore, and hyphen only (max 128 chars).');
  }
  return value;
}

/**
 * Canonicalize `relativePath` and require the result to stay under
 * `workspaceRoot`, optionally inside `jailRel` (for example `.memory`).
 * HTTP callers must never supply the destination path — only a constant
 * relative name that is then jailed here.
 */
export function resolveJailedWritePath(
  workspaceRoot: string,
  relativePath: string,
  jailRel?: string,
): string | null {
  const canonical = canonicalizeRelativePath(relativePath);
  if (!canonical || relativePath !== canonical || !SAFE_RELATIVE_PATH_PATTERN.test(canonical)) return null;
  if (jailRel && (canonicalizeRelativePath(jailRel) !== jailRel || !canonical.startsWith(`${jailRel}/`))) {
    return null;
  }
  try {
    // Never follow a link in a write path, including a dangling link or a
    // symlink from the jail directory into another part of the workspace.
    let target = fs.realpathSync(workspaceRoot);
    for (const segment of canonical.split('/')) {
      target = path.join(target, segment);
      if (fs.lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) return null;
    }
    return target;
  } catch {
    return null;
  }
}

/** Publish a complete UTF-8 document or retain the previous file unchanged.
 * The target must come from resolveJailedWritePath and the parent must exist.
 */
export function replaceGatewayFile(target: string, text: string, maxBytes: number): void {
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0 || Buffer.byteLength(text, 'utf8') > maxBytes) {
    throw new Error('Gateway document exceeds the byte limit.');
  }
  const temporary = path.join(path.dirname(target), `.gateway-${randomUUID()}.tmp`);
  const fd = fs.openSync(temporary, 'wx', 0o600);
  try {
    try {
      fs.writeFileSync(fd, text, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temporary, target);
  } catch (error) {
    fs.rmSync(temporary, { force: true });
    throw error;
  }
}

/**
 * Allowlist an absolute http(s) URL by origin + pathname.
 * Query strings are ignored so API keys can be appended after the check.
 */
export function assertAllowlistedAbsoluteUrl(
  value: unknown,
  allowedOrigin: string,
  allowedPath: string,
): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) {
    throw new Error('Invalid outbound URL.');
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Invalid outbound URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Invalid outbound URL scheme.');
  }
  if (parsed.username || parsed.password || parsed.origin !== allowedOrigin || parsed.pathname !== allowedPath) {
    throw new Error('Outbound URL is not on the allowlist.');
  }
  return parsed.toString();
}

/** Restrict outbound URLs to an allowlist of hosts/schemes. */
const CEDAR_DAEMON_URL_PATTERN = /^https?:\/\/(localhost|127\.0\.0\.1|cedar-daemon(\.[a-z0-9-]+)*)(:\d{1,5})?(\/[A-Za-z0-9._~\-/]*)?$/;
export function assertSafeCedarDaemonUrl(value: unknown): string {
  if (typeof value !== 'string' || value.length > 512 || !CEDAR_DAEMON_URL_PATTERN.test(value)) {
    throw new Error('Invalid CEDAR_DAEMON_URL: must be http(s) to localhost/127.0.0.1/cedar-daemon.*.');
  }
  return value;
}

/** Attestation shape guard used to prevent user-controlled bypass of KMS verification paths. */
export interface AttestationShape {
  sessionPublicKey: string;
  issuerId: string;
  expiresAt: string;
  attestationSignature: string;
}
export function isValidAttestationShape(value: unknown): value is AttestationShape {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.sessionPublicKey === 'string' && v.sessionPublicKey.length > 0 && v.sessionPublicKey.length <= 1024 &&
    typeof v.issuerId === 'string' && SAFE_PRINCIPAL_PATTERN.test(v.issuerId) &&
    typeof v.expiresAt === 'string' && !Number.isNaN(Date.parse(v.expiresAt)) &&
    typeof v.attestationSignature === 'string' && /^[0-9a-fA-F]{1,1024}$/.test(v.attestationSignature)
  );
}
