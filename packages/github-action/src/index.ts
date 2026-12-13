import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { verifyReceipt } from '@fidusgate/crypto-utils';
import type { AuditReceipt } from '@fidusgate/core-types';

function recentCommits() {
  // NUL-delimited fields keep multiline messages and literal pipes inside one commit.
  const output = execFileSync('git', ['log', '-n', '5', '--no-show-signature', '-z', '--format=%H%x00%B'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const fields = output.split('\0');
  if (fields.pop() !== '' || !fields.length || fields.length > 10 || fields.length % 2) {
    throw new Error('Incomplete Git history output');
  }

  const commits = [];
  for (let index = 0; index < fields.length; index += 2) {
    const hash = fields[index];
    if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(hash)) {
      throw new Error('Invalid commit ID');
    }
    commits.push({ hash, body: fields[index + 1] });
  }
  return commits;
}

async function run() {
  console.log('🛡️  FidusGate SecOps Guard Action Bootstrapping...');
  
  const rootKeyHex = process.env.INPUT_FIDUSGATE_ROOT_KEY || process.env.FIDUSGATE_ROOT_KEY;
  if (!rootKeyHex) {
    console.error('❌ Error: Missing required input: fidusgate_root_key');
    process.exit(1);
  }

  console.log('🔑 Loaded FidusGate Master Root Key for receipt validation.');

  // 1. Scan GitHub Workflow files for prompt injection vulnerabilities
  console.log('\n🔍 Phase 1: Scanning Workflow Files...');
  const workflowsDir = path.resolve(process.cwd(), '.github', 'workflows');
  let scanFailures = 0;

  if (fs.existsSync(workflowsDir)) {
    const files = fs.readdirSync(workflowsDir).filter(f => f.endsWith('.yml') || f.endsWith('.yaml'));
    console.log(`Found ${files.length} workflow files to check.`);
    
    for (const file of files) {
      const filePath = path.join(workflowsDir, file);
      const content = fs.readFileSync(filePath, 'utf8');
      
      // Look for unsafe github context references in run commands (e.g., github.event.issue.body, github.event.comment.body)
      const unsafeContextRegex = /\$\{\{\s*github\.event\.(issue|pull_request|comment|review|commits|head_commit)\.(body|title|description|message)\s*\}\}/i;
      if (unsafeContextRegex.test(content)) {
        console.error(`❌ SECURITY VIOLATION: Unsafe GitHub Context binding in ${file}!`);
        console.error(`   Ref: ${content.match(unsafeContextRegex)?.[0]}`);
        console.error(`   Remediation: Store the context value in an environment variable instead of expanding it directly in the shell.`);
        scanFailures++;
      }
    }
  } else {
    console.log('ℹ️ No workflows directory found. Skipping workflow scan.');
  }

  // 2. Scan Commit History for cryptographically attested audit receipts
  console.log('\n🔍 Phase 2: Verifying Cryptographic Commit Attestations...');
  let receiptVerificationFailures = 0;

  let commits;
  try {
    commits = recentCommits();
  } catch {
    console.error('Could not read recent Git history. Receipt verification failed.');
    process.exit(1);
  }

  console.log(`Checking receipts for ${commits.length} recent commits.`);
  for (const { hash, body } of commits) {
    const id = hash.slice(0, 7);
    try {
      const embedded = body.match(/\[fidusgate:receipt:([^\]]+)\]/);
      const json = embedded
        ? Buffer.from(embedded[1], 'base64').toString('utf8')
        : fs.readFileSync(path.resolve('.memory', 'receipts', `${hash}.json`), 'utf8');
      const receipt = JSON.parse(json) as AuditReceipt;
      if (verifyReceipt(receipt, rootKeyHex)) {
        console.log(`Receipt signature verified for ${id}.`);
      } else {
        console.error(`Receipt signature verification failed for ${id}.`);
        receiptVerificationFailures++;
      }
    } catch {
      console.error(`Receipt missing, unreadable or unverifiable for ${id}.`);
      receiptVerificationFailures++;
    }
  }

  // 3. Summarize results
  console.log('\n=========================================');
  console.log('🛡️  FidusGate SecOps Guard Summary:');
  console.log(`   Workflow Violations Found  : ${scanFailures}`);
  console.log(`   Cryptographic Receipt Fails: ${receiptVerificationFailures}`);
  console.log('=========================================');

  if (scanFailures > 0 || receiptVerificationFailures > 0) {
    console.error('\n❌ FidusGate Guard failed due to security violations or invalid attestations.');
    process.exit(1);
  } else {
    console.log('\n✅ Workflow expression and recent receipt checks passed.');
    process.exit(0);
  }
}

run().catch(err => {
  console.error('Fatal Exception in Action:', err);
  process.exit(1);
});
