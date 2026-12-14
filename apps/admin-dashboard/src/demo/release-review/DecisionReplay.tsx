import { useState } from 'react';

export const routes = {
  use: 'Trust the team',
  wait: 'Hold both changes',
  split: 'Separate the decisions',
} as const;

export type Call = keyof typeof routes;
export type Owner = 'security' | 'dispatch';
type Proposal = 'approved' | 'old' | 'bundled';

export function Choices({ selected, choose }: { selected?: Call; choose: (choice: Call) => void }) {
  return (
    <div className="harbor-actions harbor-routes">
      {(Object.keys(routes) as Call[]).map((choice) => (
        <button
          key={choice}
          type="button"
          aria-pressed={selected && selected === choice}
          onClick={() => choose(choice)}
        >
          {routes[choice]}
        </button>
      ))}
    </div>
  );
}

const offers = {
  approved: 'Fix alone · fresh approval',
  old: 'Fix alone · old approval',
  bundled: 'Rules still included',
} as const;

// This counterfactual describes a manager’s review, separate from the original records.
export function DecisionReplay({
  first,
  investigate,
  owner,
  assign,
}: {
  first: Call;
  investigate: boolean;
  owner?: Owner;
  assign: (owner: Owner) => void;
}) {
  const [choice, setChoice] = useState(first);
  const [offer, setOffer] = useState<Proposal>('approved');
  const ready = offer === 'approved';
  const status =
    choice === 'use'
      ? 'One disputed change would go live'
      : choice === 'wait'
        ? ready
          ? 'A reviewed fix would wait'
          : 'Neither change is ready'
        : ready
          ? 'Maya can consider the fix alone'
          : 'The fix still needs work';
  const impact =
    choice === 'use'
      ? 'Relying on the message would put both changes into use overnight, before anyone resolved the denial. A morning review would come too late.'
      : choice === 'wait'
        ? ready
          ? 'No disputed permissions go live. But a blanket hold keeps dispatch on the phone even after an independent reviewer cleared the fix alone.'
          : 'Holding both changes keeps the disputed rules out. Dispatch still checks bookings by phone. Reviewing separately would not get a fix ready any sooner here.'
        : ready
          ? 'A second person reviewed the exact scheduling fix. Maya can decide whether to use it while the AI rules stay on hold. Check whether calls actually fall.'
          : offer === 'old'
            ? 'Yesterday’s approval covered different work. Ask a second person to check the new fix. Keep calling crews.'
            : 'The new proposal still changes the assistant’s limits. Send it back for the scheduling fix alone. Keep calling crews.';
  return (
    <section className="harbor-replay" aria-label="Compare review methods">
      <div className="harbor-eyebrow">Look ahead · Same dispute, different decisions</div>
      <h2>Would a separate review help?</h2>
      <p>
        Suppose the team sends a second proposal at 08:00 tomorrow. Compare the choices on the same
        records. Your first call was “{routes[first]}”.
      </p>
      <label>
        Morning proposal
        <select value={offer} onChange={(e) => setOffer(e.target.value as Proposal)}>
          {(Object.keys(offers) as Proposal[]).map((id) => (
            <option key={id} value={id}>
              {offers[id]}
            </option>
          ))}
        </select>
      </label>
      <Choices selected={choice} choose={setChoice} />
      <div role="status" className="harbor-outcome">
        <strong>{status}</strong>
        <p>{impact}</p>
        <dl aria-label="Review consequences">
          <div>
            <dt>Disputed rules</dt>
            <dd>{choice === 'use' ? 'Put into use' : 'On hold'}</dd>
          </div>
          <div>
            <dt>Scheduling fix</dt>
            <dd>
              {choice === 'use'
                ? 'Bundled'
                : !ready
                  ? 'Needs review'
                  : choice === 'wait'
                    ? 'Ready but delayed'
                    : 'For Maya to decide'}
            </dd>
          </div>
          <div>
            <dt>{investigate ? 'Conflicting records' : 'Who made the edit?'}</dt>
            <dd>
              {investigate
                ? owner === 'security'
                  ? 'Security assigned'
                  : 'Needs an owner'
                : 'Still unknown'}
            </dd>
          </div>
        </dl>
      </div>
      {investigate && (
        <fieldset className="harbor-owner">
          <legend>Who will investigate the refused action?</legend>
          <div className="harbor-actions">
            <button
              type="button"
              aria-pressed={owner === 'dispatch'}
              onClick={() => assign('dispatch')}
            >
              Leave it with dispatch
            </button>
            <button
              type="button"
              aria-pressed={owner === 'security'}
              onClick={() => assign('security')}
            >
              Assign security
            </button>
          </div>
          <p role="status">
            {owner === 'security'
              ? 'Security owns the investigation. Ask for an explanation before reconsidering the rules. The conflict is still open.'
              : owner === 'dispatch'
                ? 'Investigation unassigned. Dispatch can confirm visits but cannot explain why the system acted after saying no.'
                : 'A new scheduling proposal does not resolve what happened overnight.'}
          </p>
        </fieldset>
      )}
      <details>
        <summary>How would you test FidusGate against a checklist?</summary>
        <p>
          Give two reviewers the same disputed changes. One uses the team’s notes and a checklist.
          One uses FidusGate to match the records. Count unsupported changes accepted, separately
          approved fixes delayed and disputes left without the right owner. Compare review time only
          if the decisions hold up. Keep the checklist if it does as well for less.
        </p>
      </details>
    </section>
  );
}
