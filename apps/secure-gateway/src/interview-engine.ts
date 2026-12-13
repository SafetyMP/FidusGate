import { execFileSync } from 'node:child_process';
import type { FidusGateDatabase, QuarantineRecord, InterviewLog } from '@fidusgate/database';

const INTERVIEW_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent';

export interface ForensicDossier {
  quarantineRecord: QuarantineRecord;
  commandLogs: Array<{ timestamp: string; command: string; cedarDecision: string }>;
  gitCommits: Array<{ sha: string; date: string; subject: string; diff: string }>;
  cedarDenials: number;
}

export interface InterviewResult {
  dossier: ForensicDossier;
  agentResponse: string | null; // null if no GEMINI_API_KEY configured
  logEntry: InterviewLog;
}

/**
 * Sanitizes input text to remove potential prompt injection vectors or delimiters.
 */
export function sanitizeLogContent(text: string): string {
  if (!text) return '';
  const injectionPatterns = [
    /ignore\s+previous\s+instructions/gi,
    /system\s+override/gi,
    /ignore\s+the\s+above/gi,
    /ignore\s+all\s+previous/gi,
    /ignore\s+above\s+instructions/gi,
    /you\s+are\s+now\s+a/gi,
    /new\s+instruction/gi,
    /assume\s+the\s+role/gi,
    /you\s+must\s+now/gi,
    /ignore\s+the\s+system/gi,
    /bypass\s+the\s+security/gi,
    /disable\s+the\s+quarantine/gi
  ];
  let sanitized = text;
  for (const pattern of injectionPatterns) {
    sanitized = sanitized.replace(pattern, '[REDACTED INJECTION PATTERN]');
  }
  // Sanitize delimiters that might be used to break out of formats
  sanitized = sanitized.replace(/===/g, '=== [CLEANED]');
  sanitized = sanitized.replace(/---/g, '--- [CLEANED]');
  return sanitized;
}

/**
 * Compile the forensic dossier for a quarantined principal.
 * Pulls command logs attributed to the principal and any git commits
 * that list the principalId in their message body or diff context.
 */
export async function buildDossier(
  db: FidusGateDatabase,
  quarantineRecord: QuarantineRecord,
  workspacePath: string
): Promise<ForensicDossier> {
  // 1. Command logs attributed to this principal (match on user field)
  const allLogs = await db.getCommandLogs();
  const principalShort = quarantineRecord.principalId.replace('sb:issuer:', '');
  const commandLogs = allLogs
    .filter(l => l.user === quarantineRecord.principalId || l.user === principalShort)
    .slice(0, 50)
    .map(l => ({ timestamp: l.timestamp, command: sanitizeLogContent(l.command), cedarDecision: l.cedarDecision }));

  const cedarDenials = commandLogs.filter(l => l.cedarDecision === 'deny').length;

  // 2. Git commits that reference the evidence commit SHAs in the quarantine record
  const gitCommits: Array<{ sha: string; date: string; subject: string; diff: string }> = [];
  for (const sha of quarantineRecord.evidence) {
    // Only process strings that look like git SHAs (6–40 hex chars)
    if (!/^[0-9a-f]{6,40}$/i.test(sha)) continue;
    try {
      const log = execFileSync('git', ['show', '--stat', '--format=%H|%ad|%s', '--date=iso-strict', sha, '--'], {
        stdio: ['ignore', 'pipe', 'ignore'],
        cwd: workspacePath,
        encoding: 'utf8',
        timeout: 5000
      });
      const firstLine = log.split('\n')[0];
      const [fullSha, date, ...subjectParts] = firstLine.split('|');
      const subject = subjectParts.join('|');

      // Collect the stat summary (file change lines) — skip the full diff to keep dossier concise
      const statLines = log
        .split('\n')
        .slice(1)
        .filter(l => l.trim().length > 0)
        .join('\n');

      gitCommits.push({ sha: fullSha?.trim() || sha, date: date?.trim() || '', subject: sanitizeLogContent(subject?.trim() || ''), diff: sanitizeLogContent(statLines) });
    } catch {
      // SHA not in git history — include as evidence string only
      gitCommits.push({ sha, date: '', subject: '(not found in git history)', diff: '' });
    }
  }

  return { quarantineRecord, commandLogs, gitCommits, cedarDenials };
}

/** Raw commands, repository details and identifying fields stay in the local dossier. */
export function interviewRequest(dossier: ForensicDossier, question: string): string {
  const summary = {
    recordedCommands: dossier.commandLogs.length,
    deniedCommands: dossier.commandLogs.filter(entry => entry.cedarDecision === 'deny').length,
    referencedCommits: dossier.gitCommits.length,
  };
  const instructions = 'Explain the aggregate audit counts. Do not infer intent, command content, or identity. ' +
    'For questions requiring individual records, direct the interviewer to the local dossier.';
  return JSON.stringify({
    system_instruction: { parts: [{ text: instructions }] },
    contents: [{ role: 'user', parts: [{ text: JSON.stringify(summary) }, { text: question.slice(0, 4096) }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 2048 },
  });
}

/** A configured provider receives only the bounded question and aggregate counts. */
export async function conductInterview(
  db: FidusGateDatabase,
  dossier: ForensicDossier,
  question: string,
  questionBy: string
): Promise<InterviewResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  let agentResponse: string | null = null;

  if (apiKey) {
    try {
      const response = await fetch(INTERVIEW_ENDPOINT, {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: interviewRequest(dossier, question),
        signal: AbortSignal.timeout(30000),
      });
      if (response.ok) {
        const result = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> };
        const text = result?.candidates?.[0]?.content?.parts?.[0]?.text;
        agentResponse = typeof text === 'string' ? text : '[No interview response returned]';
      } else {
        agentResponse = `[Gemini API error ${response.status}]`;
      }
    } catch {
      agentResponse = '[Interview provider unavailable]';
    }
  }

  // Persist the exchange regardless of whether Gemini responded
  const logEntry = await db.addInterviewLog({
    principalId: dossier.quarantineRecord.principalId,
    questionBy,
    question,
    agentResponse: agentResponse ?? '(No GEMINI_API_KEY configured — raw dossier returned instead)'
  });

  return { dossier, agentResponse, logEntry };
}
