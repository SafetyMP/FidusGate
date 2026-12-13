import { createHash } from 'node:crypto';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { assertSafeRelativePath, assertSafeResourceId, assertSafeSubagentId, replaceGatewayFile, resolveJailedWritePath } from './security-sanitize';

const TRACKER_MEMORY_JAIL = '.memory';

function jailedTrackerStatePath(fileName: string): string {
  const relative = `${TRACKER_MEMORY_JAIL}/${fileName}`;
  const jailed = resolveJailedWritePath(process.cwd(), relative, TRACKER_MEMORY_JAIL);
  if (!jailed) {
    throw new Error(`Tracker state path escaped the .memory jail: ${fileName}`);
  }
  return jailed;
}

/** Hard caps applied to any untrusted, HTTP-derived text that is persisted to disk. */
export const MIN_SYNTHESIS_REPORT_LEN = 50;
export const MAX_SYNTHESIS_REPORT_LEN = 32 * 1024;
const MAX_FEEDBACK_COMMENT_LEN = 8 * 1024;
const MAX_FEEDBACK_ROLE_LEN = 128;
const MAX_HISTORICAL_FEEDBACK_ENTRIES = 500;
const MAX_STATE_FILE_BYTES = 2 * 1024 * 1024;

/** Never truncate a serialized tracker. A partial JSON document cannot be recovered. */
function atomicWriteJson(filePath: string, data: unknown): void {
  const workspace = process.cwd();
  const relative = path.relative(workspace, filePath).split(path.sep).join('/');
  const target = resolveJailedWritePath(workspace, relative, TRACKER_MEMORY_JAIL);
  if (!target) throw new Error('Refusing tracker write outside the .memory jail.');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  replaceGatewayFile(target, JSON.stringify(data, null, 2), MAX_STATE_FILE_BYTES);
}

/**
 * Read a JSON file if it exists; catch ENOENT explicitly so there's no
 * existsSync-then-readFileSync race (CodeQL js/file-system-race).
 */
function safeReadJson<T>(filePath: string): T | null {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(content) as T;
  } catch (err: any) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) return null;
    throw err;
  }
}

export type BroadcastWSFn = (event: string, data: any) => void;

// ==========================================
// Stateful DevOps Compliance Tracker
// ==========================================
export interface DevOpsComplianceState {
  pipelineVerified: boolean;
  securityAudited: boolean;
  hamChecked: boolean;
  lastPipelineRun?: string;
  lastSecurityAudit?: string;
  lastHamCheck?: string;
  lastCodeModified?: string;
}

export class DevOpsComplianceTracker {
  private statePath = jailedTrackerStatePath('devops-compliance-state.json');
  private state: DevOpsComplianceState = {
    pipelineVerified: true,
    securityAudited: true,
    hamChecked: true
  };

  constructor(private broadcastWS: BroadcastWSFn) {
    this.loadState();
  }

  private loadState() {
    try {
      const loaded = safeReadJson<DevOpsComplianceState>(this.statePath);
      if (loaded) {
        this.state = loaded;
      } else {
        this.saveState();
      }
    } catch (err: any) {
      console.error('Failed to parse devops-compliance-state.json:', err.message);
    }
  }

  private saveState() {
    try {
      atomicWriteJson(this.statePath, this.state);
    } catch (err: any) {
      console.error('Failed to write devops-compliance-state.json:', err.message);
    }
  }

  public getState(): DevOpsComplianceState {
    return this.state;
  }

  public onFileModified() {
    this.state.pipelineVerified = false;
    this.state.securityAudited = false;
    this.state.hamChecked = false;
    this.state.lastCodeModified = new Date().toISOString();
    this.saveState();
    this.broadcastWS('devops_state_updated', this.getState());
  }

  public onPipelineSuccess() {
    this.state.pipelineVerified = true;
    this.state.lastPipelineRun = new Date().toISOString();
    this.saveState();
    this.broadcastWS('devops_state_updated', this.getState());
  }

  public onSecurityAuditSuccess() {
    this.state.securityAudited = true;
    this.state.lastSecurityAudit = new Date().toISOString();
    this.saveState();
    this.broadcastWS('devops_state_updated', this.getState());
  }

  public onHamCheckSuccess() {
    this.state.hamChecked = true;
    this.state.lastHamCheck = new Date().toISOString();
    this.saveState();
    this.broadcastWS('devops_state_updated', this.getState());
  }
}

// ==========================================
// Stateful Integrated Business Planning (IBP) Tracker
// ==========================================
export class TrackerInputError extends Error {}

function requirementId(value: unknown): string {
  try {
    return assertSafeResourceId(value, 'requirement ID');
  } catch {
    throw new TrackerInputError('Requirement ID must contain 1–128 letters, digits or . _ @ -');
  }
}

export function trackerTokenCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new TrackerInputError('Token counts must be nonnegative safe integers.');
  }
  return value;
}

// Perform accounting in integers. Only exact JSON-safe totals may be published.
function tokenTotal(total: bigint): number {
  if (total < 0n || total > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new TrackerInputError('Token total exceeds the safe integer range.');
  }
  return Number(total);
}

function incrementTokens(previous: number, amount: number): number {
  return tokenTotal(BigInt(trackerTokenCount(previous)) + BigInt(trackerTokenCount(amount)));
}

type ReportedUsage = {
  actualTokensInput?: unknown;
  actualTokensOutput?: unknown;
  actualTokensCached?: unknown;
};

export function declaredTokenUsage(
  fields: ReportedUsage,
  storage: 'json' | 'postgres' | 'none',
): number | undefined {
  function count(value: unknown) {
    if (value === undefined) return 0n;
    const n = trackerTokenCount(value);
    if (storage === 'postgres' && n > 2_147_483_647) {
      throw new TrackerInputError('Reported token count exceeds the PostgreSQL receipt field limit.');
    }
    return BigInt(n);
  }
  const input = count(fields.actualTokensInput);
  const output = count(fields.actualTokensOutput);
  const cached = count(fields.actualTokensCached);
  if (cached > input) throw new TrackerInputError('Cached tokens cannot exceed input tokens.');
  if (fields.actualTokensInput === undefined && fields.actualTokensOutput === undefined) return undefined;
  // Gross usage may exceed MAX_SAFE_INTEGER before the cache credit.
  return tokenTotal(input + output - cached);
}

function usagePercentage(consumed: number, budget: number): number {
  if (!Number.isSafeInteger(consumed) || consumed < 0 ||
      !Number.isSafeInteger(budget) || budget <= 0 || consumed >= budget) return 100;
  // Cedar compares this floor against an integer threshold.
  return Number((100n * BigInt(consumed)) / BigInt(budget));
}

export function trackerFilePath(value: unknown): string {
  try {
    return assertSafeRelativePath(value, 'modified file');
  } catch {
    throw new TrackerInputError('Expected a canonical workspace-relative file path.');
  }
}

function trackerText(value: unknown, label: string, max: number, min = 1): string {
  // Allow Unicode scalar values and ordinary multiline text, excluding control
  // characters other than tabs, carriage returns and line feeds.
  if (
    typeof value !== 'string' ||
    value.length > max ||
    value.trim().length < min ||
    !/^[\t\r\n\x20-\x7E\xA0-\uD7FF\uE000-\u{10FFFF}]+$/u.test(value)
  ) {
    throw new TrackerInputError(
      `Expected ${label} text of at least ${min} characters after trimming and at most ${max} characters.`,
    );
  }
  return value;
}

function synthesisEvidence(value: unknown, source: 'submission' | 'legacy-snapshot') {
  const report = trackerText(value, 'synthesis report', MAX_SYNTHESIS_REPORT_LEN, MIN_SYNTHESIS_REPORT_LEN);
  // Hash the exact submission, including whitespace. No report text enters snapshots or broadcasts.
  return {
    sha256: createHash('sha256').update(report, 'utf8').digest('hex'),
    utf8Bytes: Buffer.byteLength(report, 'utf8'),
    source,
  };
}

export interface IBPComplianceState {
  currentSprintGoal: string;
  tokenBudget: number;
  tokensConsumed: number;
  specializedTasksExecuted: string[];
  genericTasksExecuted: string[];
  crossFunctionalSynthesized: boolean;
  lastSynthesisEvidence?: ReturnType<typeof synthesisEvidence>;
  lastSynthesisTimestamp?: string;
  subagentBudgets?: Record<string, { tokenBudget: number; tokensConsumed: number }>;
}

export class IBPComplianceTracker {
  private statePath = jailedTrackerStatePath('ibp-compliance-state.json');
  private state: IBPComplianceState = {
    currentSprintGoal: "Standardize Antigravity Project Compliance and Security Integration",
    tokenBudget: 80000,
    tokensConsumed: 0,
    specializedTasksExecuted: [],
    genericTasksExecuted: [],
    crossFunctionalSynthesized: true,
    subagentBudgets: {}
  };

  constructor(private broadcastWS: BroadcastWSFn) {
    this.loadState();
  }

  private loadState() {
    try {
      const loaded = safeReadJson<IBPComplianceState & { lastSynthesisReport?: unknown }>(this.statePath);
      if (loaded) {
        const { lastSynthesisReport, ...state } = loaded;
        // Older snapshots could contain truncated text. Identify the digest as evidence
        // of the stored copy only. Defer the on-disk migration until the next normal save.
        if (Object.hasOwn(loaded, 'lastSynthesisReport')) {
          try {
            state.lastSynthesisEvidence = synthesisEvidence(lastSynthesisReport, 'legacy-snapshot');
          } catch (err) {
            if (!(err instanceof TrackerInputError)) throw err;
            delete state.lastSynthesisEvidence;
            state.crossFunctionalSynthesized = false;
          }
        }
        this.state = { ...state, subagentBudgets: state.subagentBudgets ?? {} };
      } else {
        this.saveState();
      }
    } catch (err: any) {
      this.state.crossFunctionalSynthesized = false;
      console.error('Failed to load ibp-compliance-state.json:', err.message);
    }
  }

  private saveState(next = this.state) {
    atomicWriteJson(this.statePath, next);
    this.state = next;
  }

  public getState(): IBPComplianceState {
    return this.state;
  }

  public recordTokenUsage(estimatedTokens: number) {
    this.saveState({ ...this.state, tokensConsumed: incrementTokens(this.state.tokensConsumed, estimatedTokens) });
    this.broadcastWS('ibp_state_updated', this.getState());
  }

  public logTask(type: 'specialized' | 'generic', taskName: string) {
    // Task logging alone never invalidates synthesis. Only source edits do.
    const field = type === 'specialized' ? 'specializedTasksExecuted' : 'genericTasksExecuted';
    const tasks = this.state[field];
    this.saveState({ ...this.state, [field]: tasks.includes(taskName) ? tasks : [...tasks, taskName] });
    this.broadcastWS('ibp_state_updated', this.getState());
  }

  public submitSynthesis(report: unknown) {
    const evidence = synthesisEvidence(report, 'submission');
    this.saveState({
      ...this.state,
      crossFunctionalSynthesized: true,
      lastSynthesisEvidence: evidence,
      lastSynthesisTimestamp: new Date().toISOString(),
    });
    this.broadcastWS('ibp_state_updated', this.getState());
  }

  // Fix 2: Explicit synthesis invalidation — called when a source file is modified.
  // Separating this from logTask() prevents the noise loop where every write reset synthesis.
  public invalidateSynthesis() {
    if (this.state.crossFunctionalSynthesized) {
      // A source edit has already occurred. Even a failed save must leave the
      // in-process commit gate closed until a fresh synthesis succeeds.
      this.state.crossFunctionalSynthesized = false;
      this.saveState();
      this.broadcastWS('ibp_state_updated', this.getState());
    }
  }

  public isBudgetAligned(): boolean {
    return this.state.tokensConsumed <= this.state.tokenBudget;
  }

  public getBudgetExhaustionPercentage(): number {
    return usagePercentage(this.state.tokensConsumed, this.state.tokenBudget);
  }

  public recordSubagentTokenUsage(subagentId: string, estimatedTokens: number, maxBudget?: number) {
    const safeSubagentId = assertSafeSubagentId(subagentId);
    const budgets = this.state.subagentBudgets ?? {};
    const previous = budgets[safeSubagentId];
    const updated = {
      tokenBudget: trackerTokenCount(maxBudget === undefined ? previous?.tokenBudget ?? 20000 : maxBudget),
      tokensConsumed: incrementTokens(previous?.tokensConsumed ?? 0, estimatedTokens),
    };
    this.saveState({
      ...this.state,
      subagentBudgets: { ...budgets, [safeSubagentId]: updated },
      tokensConsumed: incrementTokens(this.state.tokensConsumed, estimatedTokens),
    });
    this.broadcastWS('ibp_state_updated', this.getState());
  }

  public isSubagentBudgetAligned(subagentId: string): boolean {
    if (!this.state.subagentBudgets || !this.state.subagentBudgets[subagentId]) {
      return true;
    }
    const sub = this.state.subagentBudgets[subagentId];
    return sub.tokensConsumed <= sub.tokenBudget;
  }

  public getSubagentBudgetExhaustionPercentage(subagentId: string): number {
    if (!this.state.subagentBudgets || !this.state.subagentBudgets[subagentId]) {
      return 0;
    }
    const sub = this.state.subagentBudgets[subagentId];
    return usagePercentage(sub.tokensConsumed, sub.tokenBudget);
  }

  public addTokenBudget(amount: number) {
    if (amount === 0) throw new TrackerInputError('A budget extension must be positive.');
    this.saveState({ ...this.state, tokenBudget: incrementTokens(this.state.tokenBudget, amount) });
    this.broadcastWS('ibp_state_updated', this.getState());
  }

  public clearTasks() {
    const next = { ...this.state };
    delete next.lastSynthesisEvidence;
    delete next.lastSynthesisTimestamp;
    this.saveState({
      ...next,
      specializedTasksExecuted: [],
      genericTasksExecuted: [],
      crossFunctionalSynthesized: true,
      tokensConsumed: 0,
      subagentBudgets: {},
    });
    this.broadcastWS('ibp_state_updated', this.getState());
  }
}

// ==========================================
// Stateful Product Lifecycle Management (PLM) Tracker
// ==========================================
export interface FeedbackEntry {
  timestamp: string;
  role: string;
  comment: string;
  severity: 'info' | 'warn' | 'critical';
}

export interface PLMComplianceState {
  activeRequirementId: string | null;
  modifiedFiles: string[];
  associatedTestsWritten: boolean;
  hasApiDrift: boolean;
  driftVerified: boolean;
  releaseVersionUpdated: boolean;
  changelogUpdated: boolean;
  activeDirectives: string[];
  feedbackAligned: boolean;
  historicalFeedback: FeedbackEntry[];
}

export class PLMComplianceTracker {
  private statePath = jailedTrackerStatePath('plm-compliance-state.json');
  // Tracks last seen version per package.json path for version-bump detection (Fix 3)
  private _lastKnownPackageVersion: Record<string, string> = {};
  private state: PLMComplianceState = {
    activeRequirementId: null,
    modifiedFiles: [],
    associatedTestsWritten: false,  // Zero-trust default: agents must write tests before committing
    hasApiDrift: false,
    driftVerified: true,
    releaseVersionUpdated: true,
    changelogUpdated: true,
    activeDirectives: [],
    feedbackAligned: true,
    historicalFeedback: []
  };

  constructor(private broadcastWS: BroadcastWSFn) {
    this.loadState();
  }

  private loadState() {
    try {
      const loaded = safeReadJson<PLMComplianceState>(this.statePath);
      if (loaded) {
        this.state = {
          ...this.state,
          ...loaded,
          activeDirectives: loaded.activeDirectives || [],
          feedbackAligned: loaded.feedbackAligned !== undefined ? loaded.feedbackAligned : true,
          historicalFeedback: loaded.historicalFeedback || []
        };
        if (this.state.activeRequirementId !== null) {
          try {
            this.state.activeRequirementId = requirementId(this.state.activeRequirementId);
          } catch (err) {
            if (!(err instanceof TrackerInputError)) throw err;
            this.state.activeRequirementId = null;
            this.state.associatedTestsWritten = false;
          }
        }
      } else {
        this.saveState();
      }
    } catch (err: any) {
      console.error('Failed to parse plm-compliance-state.json:', err.message);
    }
  }

  private saveState(next = this.state) {
    atomicWriteJson(this.statePath, next);
    this.state = next;
  }

  public getState(): PLMComplianceState {
    return this.state;
  }

  public setRequirement(id: unknown) {
    // Changing requirements must preserve drift, feedback and release gates.
    this.saveState({
      ...this.state,
      activeRequirementId: requirementId(id),
      modifiedFiles: [],
      associatedTestsWritten: false,
    });
    this.broadcastWS('plm_state_updated', this.getState());
  }

  public onFileModified(pathValue: string) {
    const filePath = trackerFilePath(pathValue);
    const next = { ...this.state, modifiedFiles: [...this.state.modifiedFiles] };
    let versionUpdate: { safeFilePath: string; version: string } | undefined;
    if (filePath.startsWith('apps/') || filePath.startsWith('packages/')) {
      if (!next.modifiedFiles.includes(filePath)) {
        next.modifiedFiles.push(filePath);
      }

      const isTestFile = filePath.includes('.test.') || filePath.includes('.spec.');
      if (isTestFile) {
        next.associatedTestsWritten = true;
      } else {
        const hasTestModified = next.modifiedFiles.some(f => f.includes('.test.') || f.includes('.spec.'));
        next.associatedTestsWritten = hasTestModified;
      }

      const isSchemaOrContract = filePath.includes('schema.prisma') || filePath.includes('packages/core-types/src/');
      if (isSchemaOrContract) {
        next.hasApiDrift = true;
        next.driftVerified = false;
      }

      // Fix 3: Only set releaseVersionUpdated if the package.json write includes an actual
      // version field change. Writing package.json to add a dependency should NOT clear the
      // version-bump gate — only an explicit version bump should.
      if (filePath.endsWith('package.json')) {
        try {
          const safeFilePath = filePath;
          const baseDir = path.resolve(process.cwd());
          const absPath = path.resolve(baseDir, safeFilePath);
          if (!absPath.startsWith(baseDir + path.sep)) {
            return;
          }
          if (fs.existsSync(absPath)) {
            const pkg = JSON.parse(fs.readFileSync(absPath, 'utf8'));
            const version: string = pkg.version || '';
            const prevVersion: string = this._lastKnownPackageVersion[safeFilePath] || '';
            if (!prevVersion || version !== prevVersion) {
              versionUpdate = { safeFilePath, version };
              // Only mark updated if version actually changed (not on first write)
              if (prevVersion && version !== prevVersion) {
                next.releaseVersionUpdated = true;
              }
            }
          }
        } catch {
          // If we cannot read the file (write in-progress), do not update the gate
        }
      } else if (filePath.endsWith('CHANGELOG.md')) {
        next.changelogUpdated = true;
      }
    }
    try {
      this.saveState(next);
    } catch (error) {
      // Never grant tests or release credit for an edit that failed to save.
      // A schema change still requires review, even while storage is unavailable.
      this.state.associatedTestsWritten = false;
      if (next.hasApiDrift && !next.driftVerified) {
        this.state.hasApiDrift = true;
        this.state.driftVerified = false;
      }
      throw error;
    }
    if (versionUpdate) {
      this._lastKnownPackageVersion[versionUpdate.safeFilePath] = versionUpdate.version;
    }
    this.broadcastWS('plm_state_updated', this.getState());
  }

  public onPublishAttempt() {
    const updatedVersion = this.state.modifiedFiles.some(f => f.endsWith('package.json'));
    const updatedChangelog = this.state.modifiedFiles.some(f => f.endsWith('CHANGELOG.md'));
    this.saveState({
      ...this.state,
      releaseVersionUpdated: updatedVersion,
      changelogUpdated: updatedChangelog,
    });
    this.broadcastWS('plm_state_updated', this.getState());
  }

  public verifyDrift() {
    this.saveState({ ...this.state, driftVerified: true });
    this.broadcastWS('plm_state_updated', this.getState());
  }

  public addFeedback(role: unknown, comment: unknown, severity: unknown) {
    // Feedback roles are descriptive labels, not authorization identities.
    const safeRole = trackerText(role, 'feedback role', MAX_FEEDBACK_ROLE_LEN);
    if (!/^[\p{L}\p{N}][\p{L}\p{N} ._@/\-]*$/u.test(safeRole)) {
      throw new TrackerInputError('Invalid feedback role.');
    }
    const safeComment = trackerText(comment, 'feedback comment', MAX_FEEDBACK_COMMENT_LEN);
    if (severity !== 'info' && severity !== 'warn' && severity !== 'critical') {
      throw new TrackerInputError('Expected info, warn or critical severity.');
    }
    const entry: FeedbackEntry = {
      timestamp: new Date().toISOString(),
      role: safeRole,
      comment: safeComment,
      severity
    };
    const requiresAction = severity === 'critical' || severity === 'warn';
    this.saveState({
      ...this.state,
      historicalFeedback: [...this.state.historicalFeedback, entry].slice(-MAX_HISTORICAL_FEEDBACK_ENTRIES),
      activeDirectives: requiresAction
        ? [...this.state.activeDirectives, safeComment]
        : this.state.activeDirectives,
      feedbackAligned: requiresAction ? false : this.state.feedbackAligned,
    });
    this.broadcastWS('plm_state_updated', this.getState());
  }

  public alignFeedback(id: unknown, justification: unknown) {
    requirementId(id);
    trackerText(justification, 'alignment justification', MAX_FEEDBACK_COMMENT_LEN);
    this.saveState({ ...this.state, feedbackAligned: true, activeDirectives: [] });
    this.broadcastWS('plm_state_updated', this.getState());
  }

  public clearTasks() {
    this.saveState({
      ...this.state,
      activeRequirementId: null,
      modifiedFiles: [],
      associatedTestsWritten: true,
      hasApiDrift: false,
      driftVerified: true,
      releaseVersionUpdated: true,
      changelogUpdated: true,
      activeDirectives: [],
      feedbackAligned: true,
      historicalFeedback: [],
    });
    this.broadcastWS('plm_state_updated', this.getState());
  }
}
