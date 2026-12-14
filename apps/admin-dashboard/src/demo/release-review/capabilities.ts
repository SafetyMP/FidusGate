// These are links into the repository. Only generated, data-only rule tables run here.
const gateway = 'apps/secure-gateway/src/';
const api = gateway + 'index.ts';
const cedarTests = gateway + 'cedar.test.ts';
const ui = 'apps/admin-dashboard/src/';
const tab = ui + 'tabs/';
const connected = ui + 'connected/';
const demo = ui + 'demo/';
const review = demo + 'release-review/';
const db = 'packages/database/src/';

type Links = Record<string, string>;
export type Feature = {
  name: string;
  runtime: string;
  behavior: string;
  inspect: string;
  limit: string;
  code: Links;
  checks: Links;
  rule?: 'reply' | 'submission' | 'coverage';
};

export const areas: { name: string; features: Feature[] }[] = [
  {
    name: 'Gateway & Cedar',
    features: [
      {
        name: 'Cedar reply contract',
        runtime: 'Rust daemon + TypeScript gateway',
        rule: 'reply',
        behavior:
          'The daemon evaluates the policy against a schema and tracker context. The gateway needs an explicit allow and an empty error list from a successful reply.',
        inspect:
          'Leave the decision on allow. Compare a clean evaluation with one that reports an error.',
        limit:
          'The browser checks the reply facts only. It never evaluates a policy. An unavailable daemon denies by default.',
        code: {
          'Rust evaluator': 'packages/cedar-daemon/src/main.rs',
          Policy: 'policy.cedar',
          Schema: 'policy.cedarschema',
          'Reply parser': gateway + 'cedar-remote.ts',
          'Required facts': gateway + 'cedar-reply-facts.ts',
        },
        checks: {
          'Reply tests': gateway + 'cedar-remote.test.ts',
          'Lean contract': 'lean/CedarReply.lean',
        },
      },
      {
        name: 'Protocol & seven tools',
        runtime: 'Gateway · MCP over stdio and HTTP',
        behavior:
          'Both transports support read_file, list_directory, search_code and execute_command. Only stdio accepts write_file, patch_file and submit_ibp_synthesis.',
        inspect:
          'Compare discovery with tools/list in the protocol tests. Follow a stdio write to its policy decision and receipt when signing is available.',
        limit:
          'A receipt can accompany a denial. Planning synthesis is separate from the six-tool Cedar and receipt path. Only requests routed through the gateway encounter its checks.',
        code: {
          'HTTP transport': gateway + 'mcp-http.ts',
          'Tool dispatch': gateway + 'mcp-server.ts',
          'Tool receipts': gateway + 'tool-call-receipt.ts',
        },
        checks: {
          'Protocol tests': gateway + 'mcp-protocol.test.ts',
          'Tool responses': gateway + 'tool-call-receipt.test.ts',
        },
      },
      {
        name: 'Sessions & principal identity',
        runtime: 'Gateway · development sessions',
        behavior:
          'Bootstrap credentials issue role-scoped tokens. Session signing and principal checks are separate from the bearer token. HTTP and WebSocket clients have authentication checks.',
        inspect:
          'Compare a valid session with an unknown principal. Follow the tests for missing credentials, wrong audience and production startup.',
        limit:
          'The development bootstrap key can request any demo role. Production authentication is unfinished and startup refuses production mode.',
        code: {
          'Session API': api,
          'Principal check': gateway + 'principal-signature.ts',
          'Startup guard': gateway + 'production-auth.ts',
          'Production profile': gateway + 'production-profile.ts',
        },
        checks: {
          'Principal tests': gateway + 'principal-signature.test.ts',
          'Authentication tests': gateway + 'production-auth.test.ts',
          'Startup tests': gateway + 'production-profile.test.ts',
        },
      },
      {
        name: 'Policy playground & drafts',
        runtime: 'Connected console · Policy playground',
        behavior:
          'Load a preset or draft, change the request context and compare active and draft simulations. Policy chat uses optional Gemini or a rule-based fallback. The administrator confirms application separately.',
        inspect:
          'Compare the preset and apply tests. The local policy:dry-run CLI also uses the TypeScript evaluator. Validate real policy files with the Cedar CLI.',
        limit:
          'The simulator implements a subset. A suggested policy, a simulation and a running daemon decision have different meanings.',
        code: {
          Playground: tab + 'PolicyTab.tsx',
          'Draft and reload API': api,
          'Prompt checks': gateway + 'ai-firewall.ts',
          'Local evaluator': gateway + 'cedar-evaluator.ts',
          'Dry run': 'scripts/dry-run-policy.js',
        },
        checks: {
          'Draft controls': tab + 'ConnectedWorkflows.test.tsx',
          'Policy checks': cedarTests,
          'CLI validation': 'scripts/cedar-validate.sh',
        },
      },
    ],
  },
  {
    name: 'Receipts & storage',
    features: [
      {
        name: 'Admission after a policy change',
        runtime: 'Gateway · verified receipts',
        rule: 'submission',
        behavior:
          'A signed decision may disagree with today’s policy. Admission compares the two without changing the signed payload.',
        inspect:
          'Keep the signed allow and the current denial. Switch enforcement to observation and compare the storage outcome.',
        limit:
          'This rule assumes a verified envelope. No signature runs in this example and no receipt is written.',
        code: {
          'Receipt types': 'packages/core-types/src/index.ts',
          Ingestion: gateway + 'receipt-submission.ts',
          'Decision table': gateway + 'receipt-submission.generated.ts',
        },
        checks: {
          'All eight combinations': gateway + 'receipt-submission.test.ts',
          'Lean contract': 'lean/ReceiptSubmission.lean',
        },
      },
      {
        name: 'PostgreSQL chain coverage',
        runtime: 'Database · PostgreSQL',
        rule: 'coverage',
        behavior:
          'New rows preserve exact hash input and chain position. Legacy projections cannot reconstruct the original signed bytes.',
        inspect:
          'Add a historical row to a valid segment. Then mark the segment broken and compare the status.',
        limit:
          'This is the coverage rule after integrity checking. It neither queries PostgreSQL nor authenticates the signer.',
        code: {
          'Segment verification': db + 'receipt-segment.ts',
          'Coverage table': db + 'receipt-coverage.ts',
          Prisma: 'packages/database/prisma/schema.prisma',
        },
        checks: {
          'PostgreSQL tests': 'packages/database/test/postgres-receipts.cjs',
          'Lean contract': 'lean/ReceiptCoverage.lean',
        },
      },
      {
        name: 'Signing keys & providers',
        runtime: 'Crypto library · optional KMS',
        behavior:
          'Ed25519 signs serialized payloads. The library supports local keys, Vault Transit and Google Cloud KMS. The gateway also manages its session signer.',
        inspect:
          'Compare round-trip, wrong-key, tampering and provider-failure tests. Inspect which public key the verifier actually receives.',
        limit:
          'AWS signing is unsupported. Development transport failures can fall back to local keys. Tests cannot attest to custody at a live provider.',
        code: {
          'Crypto utilities': 'packages/crypto-utils/src/index.ts',
          'Gateway signer': gateway + 'gateway-signer.ts',
          'Vault initialization': 'scripts/vault-init.sh',
        },
        checks: {
          'Provider tests': 'packages/crypto-utils/src/crypto.test.ts',
          'Development signatures': gateway + 'development-receipts.test.ts',
        },
      },
      {
        name: 'Local store & seed repair',
        runtime: 'Database · development JSON',
        behavior:
          'A new local store can start with signed examples. The maintenance command recognizes the historical placeholder set and backs it up before a scoped repair.',
        inspect:
          'Read the preservation tests before using seed:receipts:repair. Compare a fresh store with an existing empty or unrecognized one.',
        limit:
          'Never reset a live store to make a test pass. Production and configured PostgreSQL cannot generate these examples.',
        code: {
          Storage: db + 'index.ts',
          'Seed generation': gateway + 'development-receipts.ts',
          'Repair CLI': gateway + 'repair-development-receipts.ts',
        },
        checks: {
          'Store tests': db + 'development-receipts.test.ts',
          'Production guard': db + 'production-persistence.test.ts',
        },
      },
    ],
  },
  {
    name: 'Connected workspaces',
    features: [
      {
        name: 'Decisions & Receipt verifier',
        runtime: 'Connected console · gateway API',
        behavior:
          'Search receipts, inspect arguments and reasons, then pass the original JSON to verification. Chain health and the result for one signature appear separately.',
        inspect:
          'Check how editing the input clears an earlier result. Compare malformed JSON, an invalid signature and an unavailable verifier.',
        limit:
          'A connected check submits the receipt to the gateway. The dispatch comparison uses public fixtures in this browser.',
        code: {
          Decisions: connected + 'ConnectedDecisions.tsx',
          Verifier: connected + 'ConnectedVerifier.tsx',
          'Gateway API': api,
        },
        checks: {
          'Decision tests': connected + 'ConnectedDecisions.test.tsx',
          'Verifier tests': connected + 'ConnectedVerifier.test.tsx',
        },
      },
      {
        name: 'Transactions & Forensics',
        runtime: 'Connected console · audit records',
        behavior:
          'The transaction ledger records identifiers, masks selected personal fields and flags suspicious values. Forensics filters command history and supports role-gated compliance exports.',
        inspect:
          'Compare the transaction route’s masking conditions with the ledger display. Check the timeline search and administrator or auditor controls.',
        limit:
          'Masking is heuristic. The ledger does not settle payments. An export cannot establish that all events were captured.',
        code: {
          Transactions: gateway + 'routes/transactions.ts',
          Ledger: tab + 'LedgerTab.tsx',
          Forensics: tab + 'ForensicsTab.tsx',
          'Command logs': api,
        },
        checks: {
          'Timeline filters': tab + 'ConnectedWorkflows.test.tsx',
          'Workspace tests': connected + 'ConnectedApp.test.tsx',
        },
      },
      {
        name: 'Agent readiness',
        runtime: 'Connected console · authenticated reads',
        behavior:
          'Agent readiness reports requirements, tests, drift, feedback, delivery checks and planning capacity. Admins can open read-only quarantine history.',
        inspect:
          'Choose Agent readiness in Technical. Model a detailed report and compare the pending budget request as an auditor and an admin. In the connected console, use Governance for real requests.',
        limit:
          'These are tracker reports. Passing checks cannot grant authorization. Missing facts can leave prerequisites unknown.',
        code: {
          'Readiness workspace': connected + 'AgentReadiness.tsx',
          'Shared interpretation': ui + 'lib/readiness.ts',
          'Practice case': review + 'ReadinessPractice.tsx',
          Navigation: connected + 'ConnectedShell.tsx',
          'Gateway status': api,
        },
        checks: {
          'Practice tests': review + 'ReadinessPractice.test.tsx',
          'Roles and session expiry': connected + 'ConnectedApp.test.tsx',
        },
      },
      {
        name: 'Governance & service health',
        runtime: 'Connected console · operations',
        behavior:
          'Governance shows budgets and approval queues, supports admin circuit-breaker changes and exports unsigned snapshots. The browser polls with a session token. The server also has WebSocket events, health and private metrics.',
        inspect:
          'Compare developer and auditor controls. Check the circuit-breaker tests for a configuration read failure, then inspect disconnect cleanup and stale metrics.',
        limit:
          'Disconnect clears browser state. It cannot revoke an issued token or cancel work already submitted. Health alone says nothing about authorization.',
        code: {
          Governance: tab + 'ComplianceTab.tsx',
          'System settings': gateway + 'routes/system.ts',
          Health: gateway + 'routes/health.ts',
          'Circuit breaker': gateway + 'circuit-breaker-gate.ts',
          Console: ui + 'App.tsx',
        },
        checks: {
          'Role tests': tab + 'GovernanceControls.test.tsx',
          'Gate tests': gateway + 'circuit-breaker-gate.test.ts',
          'Session tests': connected + 'ConnectedApp.test.tsx',
        },
      },
      {
        name: 'Sandbox & change review',
        runtime: 'Connected console · isolated local runtime',
        behavior:
          'Run permitted playbooks under command checks and throttling. Review suggested corrections, workspace drift and patches. Sync, reconciliation, restore and admin patch application are separate operations.',
        inspect:
          'Compare allowlist and autofix tests, then follow a drift record into reconciliation. Inspect the optional WASI runner separately from Docker isolation.',
        limit:
          'Syscall displays use simulated events. Illustrative WASM files do not implement Cedar or demonstrate kernel isolation.',
        code: {
          Sandbox: tab + 'SandboxTab.tsx',
          'Command audit': gateway + 'command-auditor.ts',
          'Sandbox script': 'scripts/sandbox-execute.sh',
          WASI: gateway + 'wasi-runner.ts',
          'Syscall simulation': gateway + 'ebpf-monitor.ts',
          'Drift and patches': api,
        },
        checks: {
          'Command and drift tests': cedarTests,
          'Workspace isolation': gateway + 'subagent.test.ts',
          'UI controls': tab + 'GovernanceControls.test.tsx',
        },
      },
    ],
  },
  {
    name: 'Controls & orchestration',
    features: [
      {
        name: 'Consensus & expiry',
        runtime: 'Gateway · human approvals',
        behavior:
          'A command classifier selects an approval threshold. The gateway verifies attestations, maintains pending requests and supports expiry, aggregation and administrator override.',
        inspect:
          'Trace a request with one invalid stored approval. Compare the expiry worker with duplicate and self-approval controls in Governance.',
        limit:
          'The aggregation example includes simulated key arithmetic. Inspect individual signatures before relying on approvals.',
        code: {
          Classifier: gateway + 'consensus-auditor.ts',
          Attestations: gateway + 'consensus-attestation.ts',
          Expiry: gateway + 'cron-worker.ts',
          'Approval API': api,
        },
        checks: {
          'Attestation tests': gateway + 'consensus-attestation.test.ts',
          'Approval controls': tab + 'GovernanceControls.test.tsx',
          'Expiry tests': cedarTests,
        },
      },
      {
        name: 'Quarantine & investigations',
        runtime: 'Gateway · administrator review',
        behavior:
          'Principal violations can trigger quarantine. An administrator can inspect a dossier, record an interview and manage quarantine. The optional interview provider receives a bounded question and aggregate counts.',
        inspect:
          'Compare read-only and write decisions under quarantine. Inspect the dossier tests and offline interview record.',
        limit:
          'An interview response is context for investigation. It cannot establish authorship or intent.',
        code: {
          'Interview engine': gateway + 'interview-engine.ts',
          'Quarantine API': api,
          'Tool gating': gateway + 'mcp-server.ts',
        },
        checks: {
          'Quarantine tests': gateway + 'bypass-validation.test.ts',
          'Sanitization tests': gateway + 'security-sanitize.test.ts',
        },
      },
      {
        name: 'Budgets & model routing',
        runtime: 'Gateway · planning and subagents',
        behavior:
          'The planning tracker records synthesis reports, global and subagent token budgets. Users request extensions and admins approve or reject them. The router considers task complexity and remaining capacity.',
        inspect:
          'Compare a complex task with a constrained subagent budget in the router tests. Check extension approval and rejection separately.',
        limit:
          'Routing returns a recommendation. It does not invoke the model. Declared token usage is not provider billing data.',
        code: {
          'Budget tracker': gateway + 'compliance-trackers.ts',
          'Model router': gateway + 'model-router.ts',
          'Budget API': api,
        },
        checks: { 'Budget isolation': gateway + 'subagent.test.ts', 'Extension tests': cedarTests },
      },
      {
        name: 'Requirements, CI & findings',
        runtime: 'Gateway · compliance trackers',
        behavior:
          'PLM tracks active requirements, tests, drift, feedback alignment and release metadata. DevOps tracks pipeline and audit status. Submitted findings update state and can trigger webhook alerts for High severity.',
        inspect:
          'Trace a requirement and a modified file into the policy context. Compare a findings batch with a High result against one without it.',
        limit:
          'Readiness depends on supplied events. These trackers cannot certify a release or guarantee webhook delivery.',
        code: {
          'Requirement API': gateway + 'routes/plm.ts',
          'Findings API': gateway + 'routes/findings.ts',
          Trackers: gateway + 'compliance-trackers.ts',
          'Readiness API': api,
        },
        checks: {
          'Tracker and broadcast tests': cedarTests,
          'Context projection': gateway + 'cedar-remote.test.ts',
        },
      },
      {
        name: 'Workspace & outbound checks',
        runtime: 'Gateway · request boundaries',
        behavior:
          'Path validation constrains supported file operations. The proxy middleware asks the local evaluator about outbound hosts. Command checks also operate independently of policy evaluation.',
        inspect:
          'Read the path tests beside the proxy’s allow and denial branches. Compare workspace validation with the command auditor’s structured feedback.',
        limit:
          'The middleware applies only to requests sent through it. It does not monitor every network connection or host process.',
        code: {
          'Workspace checks': gateway + 'security-sanitize.ts',
          'Proxy middleware': gateway + 'proxy-verifier.ts',
          'Command checks': gateway + 'command-auditor.ts',
        },
        checks: {
          'Path tests': gateway + 'security-sanitize.test.ts',
          'Command tests': cedarTests,
        },
      },
    ],
  },
  {
    name: 'Review & automation',
    features: [
      {
        name: 'Dispatch, evidence & pilot',
        runtime: 'Browser · fictional case',
        behavior:
          'Dispatch compares three choices. The ticket desk checks signed copies and file history, then prepares a handoff. The pilot worksheet compares ordinary logs, standard exports and signed receipts.',
        inspect:
          'Switch the forwarded copy to the original in the signature comparison. Inspect how two valid copies change the conflict finding while file attribution stays open.',
        limit:
          'The worksheet uses illustrative assumptions. Dispatch savings belong to a scheduling fix. Measure investigation time and missed conflicts separately.',
        code: {
          Dispatch: review + 'BusinessCase.tsx',
          'Ticket desk': demo + 'EvidenceDesk.tsx',
          'Trace stages': demo + 'CaseEvidence.tsx',
          'Pilot worksheet': demo + 'ReviewCase.tsx',
        },
        checks: {
          'Dispatch tests': review + 'BusinessCase.test.tsx',
          'Evidence tests': demo + 'index.test.ts',
          'Handoff proof': 'lean/Handoff.lean',
        },
      },
      {
        name: 'Protected changes & imports',
        runtime: 'Browser + optional local GitHub CLI',
        behavior:
          'The reviewer matches a GitHub snapshot, scope, approvals and a decision journal or OPA batch. It distinguishes request, decision, execution, file change and attribution. A receipt fingerprint identifies input text.',
        inspect:
          'Compare a matching journal with a different request in the engineering exercise. Check how a denial paired with observed execution changes the escalation.',
        limit:
          'Reviewers qualify sources independently. The exporter is read-only and cannot capture an atomic history. A fingerprint cannot authenticate a receipt.',
        code: {
          Reviewer: review + 'ReleaseReview.tsx',
          Engineering: review + 'EngineeringCase.tsx',
          'Review logic': review + 'review.ts',
          'Snapshot CLI': 'scripts/export-release-review.py',
        },
        checks: {
          'Review tests': review + 'review.test.ts',
          'CLI tests': 'scripts/test-release-review-export.py',
          'Review proof': 'lean/ReleaseReview.lean',
        },
      },
      {
        name: 'GitHub Action & workflow checks',
        runtime: 'Local action · prepared runner',
        behavior:
          'The compiled action scans selected workflow expressions and verifies receipt markers or cached receipts for up to five visible commits. The standalone workflow scanner and optional Gemini PR review run separately.',
        inspect:
          'Inspect missing-history and invalid-receipt tests. Confirm the runner builds the action and receives an independently trusted public key.',
        limit:
          'A shallow checkout narrows coverage. A valid signature does not bind a commit to a tool call. The separate review workflow can skip when credentials are absent.',
        code: {
          'Action entry': 'packages/github-action/src/index.ts',
          'Action manifest': 'packages/github-action/action.yml',
          'Workflow scanner': 'scripts/workflow-scanner.js',
          'Review workflow': '.github/workflows/ci-agent-pipeline.yml',
        },
        checks: {
          'Action tests': 'packages/github-action/src/index.test.ts',
          'Runner setup': 'packages/github-action/README.md',
        },
      },
      {
        name: 'Proofs, CI & distribution',
        runtime: 'Local tooling + GitHub Actions',
        behavior:
          'Lean generates the handoff, release review, Cedar reply, receipt admission and chain coverage rules. CI compares generated TypeScript byte for byte. Separate workflows build the static site, containers and release archives.',
        inspect:
          'Run ./scripts/check-lean.sh with Elan. Compare the scoped dashboard checks with the disposable Docker harness and the PostgreSQL job.',
        limit:
          'The proofs cover supplied facts and rule outputs. They do not verify external records, live infrastructure or business outcomes.',
        code: {
          'Build graph': 'turbo.json',
          'Live demo': '.github/workflows/pages.yml',
          Containers: '.github/workflows/docker-publish.yml',
          Release: '.github/workflows/release.yml',
        },
        checks: {
          'Proof comparison': 'scripts/check-lean.sh',
          'Verification harness': 'scripts/harness/verify.sh',
          'CI jobs': '.github/workflows/ci.yml',
        },
      },
    ],
  },
];
