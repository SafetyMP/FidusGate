export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function gateState(value: unknown) {
  return value === true ? 'Passing' : value === false ? 'Review needed' : 'Unknown';
}

export function readinessSummary(input: unknown) {
  const data = record(input);
  const gates = record(data.gates);
  const requirements = record(gates.plm);
  const pipeline = record(gates.devops);
  const budget = record(gates.ibp);
  const requirement =
    typeof requirements.active_requirement_id === 'string' &&
    requirements.active_requirement_id.trim();
  const tokens = budget.budget_remaining_tokens;
  const tokensValid = typeof tokens === 'number' && Number.isSafeInteger(tokens) && tokens >= 0;
  const summary = [
    {
      name: 'Requirement and tests',
      passing: requirements.passing,
      fields: [
        ['Active requirement', requirement || 'No requirement reported'],
        ['Tests associated', gateState(requirements.associated_tests_written)],
        [
          'API drift',
          requirements.has_api_drift === false
            ? 'None reported'
            : requirements.has_api_drift === true
              ? gateState(requirements.drift_verified)
              : 'Unknown',
        ],
        ['Feedback aligned', gateState(requirements.feedback_aligned)],
      ],
    },
    {
      name: 'Delivery checks',
      passing: pipeline.passing,
      fields: [
        ['Pipeline', gateState(pipeline.pipeline_verified)],
        ['Security audit', gateState(pipeline.security_audited)],
        ['Drift check', gateState(pipeline.ham_checked)],
      ],
    },
    {
      name: 'Planning and budget',
      passing: budget.passing,
      fields: [
        [
          'Synthesis',
          budget.synthesis_required === false
            ? 'Recorded'
            : budget.synthesis_required === true
              ? 'Required'
              : 'Unknown',
        ],
        ['Tokens remaining', tokensValid ? tokens.toLocaleString() : 'Unknown'],
      ],
    },
  ];
  const breaker = data.circuit_breaker_active;
  const allPassing = summary.every((group) => group.passing === true);
  // The gateway's suggested next action can omit an open security or budget gate.
  // Report the explicit facts instead. A commit flag is never an authorization.
  const commit =
    data.ready_to_commit === false || summary.some((group) => group.passing === false)
      ? 'Review needed'
      : data.ready_to_commit === true &&
          allPassing &&
          requirement &&
          requirements.associated_tests_written === true &&
          requirements.feedback_aligned === true &&
          (requirements.has_api_drift === false ||
            (requirements.has_api_drift === true && requirements.drift_verified === true)) &&
          pipeline.pipeline_verified === true &&
          pipeline.security_audited === true &&
          pipeline.ham_checked === true &&
          budget.synthesis_required === false &&
          tokensValid
        ? 'Passing'
        : 'Unknown';
  return { summary, breaker, commit };
}
