import { type ReactNode, useState } from 'react';
import { receiptCoverage } from '../../../../../packages/database/src/receipt-coverage';
import { requiredCedarReplyFacts } from '../../../../secure-gateway/src/cedar-reply-facts';
import { receiptSubmission } from '../../../../secure-gateway/src/receipt-submission.generated';
import { areas, type Feature } from './capabilities';
import { Source } from './SourceTrace';
import './project-explorer.css';

function Choice({
  label,
  choices,
  value,
  change,
}: {
  label: string;
  choices: string[];
  value: number;
  change: (index: number) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => change(Number(event.target.value))}>
        {choices.map((choice, index) => (
          <option key={choice} value={index}>
            {choice}
          </option>
        ))}
      </select>
    </label>
  );
}

function RuleCheck({ rule }: { rule: NonNullable<Feature['rule']> }) {
  const [first, setFirst] = useState(0);
  const [second, setSecond] = useState(0);
  const [third, setThird] = useState(0);
  let inputs: ReactNode;
  let result: string;
  let reason: string;
  switch (rule) {
    case 'reply': {
      const facts = { explicitAllow: first === 0, emptyErrorList: second === 0 };
      const missing = requiredCedarReplyFacts.filter((fact) => !facts[fact]);
      result = missing.length ? 'deny' : 'allow';
      reason = missing.length
        ? 'Missing criteria · ' + missing.join(' + ')
        : 'Both required facts are present.';
      inputs = (
        <>
          <Choice
            label="Daemon decision"
            choices={['Allow', 'Deny', 'Missing']}
            value={first}
            change={setFirst}
          />
          <Choice
            label="Evaluation errors"
            choices={['Empty list', 'One error', 'Missing list']}
            value={second}
            change={setSecond}
          />
        </>
      );
      break;
    }
    case 'submission': {
      result =
        receiptSubmission[third ? 'observe' : 'enforce'][first ? 'deny' : 'allow'][
          second ? 'allow' : 'deny'
        ];
      reason =
        result === 'reject'
          ? 'Do not append this receipt.'
          : result === 'recordOnly'
            ? 'Keep the signed record without treating it as an approval.'
            : 'Both decisions allow. Preserve the original signed record.';
      inputs = (
        <>
          <Choice
            label="Signed decision"
            choices={['Allow', 'Deny']}
            value={first}
            change={setFirst}
          />
          <Choice
            label="Current policy"
            choices={['Deny', 'Allow']}
            value={second}
            change={setSecond}
          />
          <Choice
            label="Admission mode"
            choices={['Enforce', 'Observe']}
            value={third}
            change={setThird}
          />
        </>
      );
      break;
    }
    case 'coverage': {
      result = receiptCoverage[first === 0 ? 1 : 0][second === 0 ? 0 : 1];
      reason =
        result === 'invalid'
          ? 'The checked segment failed.'
          : result === 'unverifiable'
            ? 'A legacy row leaves the full history unresolved.'
            : 'The supplied segment passes with no legacy rows.';
      inputs = (
        <>
          <Choice
            label="Checked segment"
            choices={['Valid', 'Broken']}
            value={first}
            change={setFirst}
          />
          <Choice
            label="Legacy rows"
            choices={['None', 'One or more']}
            value={second}
            change={setSecond}
          />
        </>
      );
      break;
    }
  }
  return (
    <div className="fg-rule">
      <strong>Browser check · generated rule</strong>
      <div className="fg-choices">{inputs}</div>
      <div className="fg-answer" role="status">
        <code>{result}</code> {reason}
      </div>
    </div>
  );
}

function References({ links, label }: { links: Feature['code']; label: string }) {
  return (
    <div className="fg-references">
      <strong>{label}</strong>
      {Object.entries(links).map(([title, path]) => (
        <Source key={path} path={path}>
          {title}
        </Source>
      ))}
    </div>
  );
}

export function ProjectExplorer({ inline = false }: { inline?: boolean } = {}) {
  const [group, setGroup] = useState(0);
  const [selected, setSelected] = useState(0);
  const features = areas[group].features;
  const feature = features[selected];
  const content = (
    <section className="fg-body" aria-label="Project features">
      <div className="fg-choices">
        <Choice
          label="Subsystem"
          choices={areas.map((area) => area.name)}
          value={group}
          change={(index) => {
            setGroup(index);
            setSelected(0);
          }}
        />
        <Choice
          label="Feature"
          choices={features.map((item) => item.name)}
          value={selected}
          change={setSelected}
        />
      </div>
      <div aria-live="polite">
        <strong className="fg-runtime">{feature.runtime}</strong>
        <p>{feature.behavior}</p>
        <p>
          <strong>Try this</strong> · {feature.inspect}
        </p>
      </div>
      {feature.rule && <RuleCheck key={feature.rule} rule={feature.rule} />}
      <p className="fg-limit">
        <strong>Scope</strong> · {feature.limit}
      </p>
      <References links={feature.code} label="Source" />
      <References links={feature.checks} label="Checks" />
      <small>
        Only the browser examples run here. Source and check links open GitHub. No service calls or
        writes occur.
      </small>
    </section>
  );
  if (inline) return <div className="fg-explorer">{content}</div>;
  return (
    <details className="fg-explorer">
      <summary>
        Explore the full project · {areas.reduce((sum, area) => sum + area.features.length, 0)}{' '}
        features
      </summary>
      {content}
    </details>
  );
}
