import { useEffect, useRef, useState } from 'react';
import { DEMO_DECISIONS } from './demo';
import { PilotWorksheet } from './demo/ReviewCase';
import { EvidenceDesk, type CaseDocument } from './demo/EvidenceDesk';
import type { Packet } from './demo/caseRecords';
import { CaseEvidence, stages, type Stage } from './demo/CaseEvidence';
import { BusinessCase } from './demo/release-review/BusinessCase';
import { EngineeringCase } from './demo/release-review/EngineeringCase';
import { ReleaseReview } from './demo/release-review/ReleaseReview';
import './ReceiptConsole.css';

const archive = DEMO_DECISIONS.find((item) => item.id === 'FG-1048')!;
type Route = {
  page: 'case' | 'technical' | 'release-review';
  packet: Packet;
  fixture: 'FG-1048' | 'FG-1047';
  stage: Stage;
  section: string;
  document: CaseDocument;
};
function readRoute(): Route {
  const [slug, query] = location.hash.replace(/^#\/?/, '').split('?');
  const params = new URLSearchParams(query);
  const rawStage = params.get('stage');
  const stage =
    stages.find((item) => item.id === rawStage)?.id ??
    (slug === 'verify' ? 'signature' : 'request');
  const packet =
    params.get('packet') === 'original'
      ? 'original'
      : params.get('packet') === 'received' || !slug || slug === 'case'
        ? 'received'
        : 'original';
  const doc = params.get('doc');
  return {
    document: doc === 'history' || doc === 'neighbor' ? doc : packet,
    page: ['technical', 'decisions', 'playground', 'verify', 'about'].includes(slug)
      ? 'technical'
      : slug === 'release-review'
        ? 'release-review'
        : 'case',
    packet,
    fixture: params.get('fixture') === 'FG-1047' ? 'FG-1047' : 'FG-1048',
    stage,
    section:
      slug === 'release-review' && params.get('view') === 'engineering'
        ? 'engineering'
        : slug === 'pilot' || params.get('section') === 'economics'
          ? 'economics'
          : params.get('section') === 'investigation'
            ? 'investigation'
            : '',
  };
}
function href(route: Route) {
  const params = new URLSearchParams({
    packet: route.packet,
    fixture: route.fixture,
    stage: route.stage,
  });
  if (route.document === 'history' || route.document === 'neighbor')
    params.set('doc', route.document);
  if (route.page === 'case' && route.section) params.set('section', route.section);
  return '#/' + route.page + '?' + params.toString();
}
export default function ReceiptConsole() {
  const [route, setRoute] = useState(readRoute);
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    const update = () => setRoute(readRoute());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  useEffect(() => {
    const target =
      route.page === 'case' && route.section
        ? document.getElementById('case-' + route.section)
        : main.current;
    target?.focus({ preventScroll: true });
    if (route.page === 'case' && route.section) target?.scrollIntoView?.({ block: 'start' });
    else window.scrollTo({ top: 0 });
  }, [route.page, route.section]);
  function replace(patch: Partial<Route>) {
    const next = { ...route, ...patch };
    window.history.replaceState(null, '', href(next));
    setRoute(next);
  }
  const caseHref = href({ ...route, page: 'case', section: 'investigation' });
  const pilotHref = href({ ...route, page: 'case', section: 'economics' });
  function chooseDocument(document: CaseDocument) {
    const packet = document === 'original' || document === 'received' ? document : route.packet;
    replace({
      document,
      packet,
      fixture: document === 'neighbor' ? 'FG-1047' : 'FG-1048',
      stage: document === 'history' ? 'effect' : 'signature',
    });
  }
  const technicalHref = href({ ...route, page: 'technical' });
  return (
    <>
      <a
        href="#content"
        className="skip"
        onClick={(e) => {
          e.preventDefault();
          main.current?.focus();
        }}
      >
        Skip to content
      </a>
      <header className="study-header">
        <a className="study-brand" href="#/case">
          FidusGate
        </a>
        <nav aria-label="FidusGate navigation">
          <a href="#/case" aria-current={route.page === 'case' ? 'page' : undefined}>
            Business case
          </a>
          <a href="#/release-review" aria-current={route.page === 'release-review' ? 'page' : undefined}>
            Release review
          </a>
          <a href={technicalHref} aria-current={route.page === 'technical' ? 'page' : undefined}>
            Technical guide
          </a>
        </nav>
      </header>
      <main ref={main} id="content" tabIndex={-1} className="study-main">
        <div hidden={route.page !== 'case'}>
          <div hidden={Boolean(route.section)}>
            <BusinessCase
              investigationHref={href({
                ...route, page: 'case', section: 'investigation', document: 'received',
                packet: 'received', fixture: 'FG-1048', stage: 'signature',
              })}
            />
          </div>
          <div hidden={route.section !== 'investigation'}>
            <EvidenceDesk
              active={route.document}
              onSelect={chooseDocument}
              technicalHref={href({
                ...route,
                page: 'technical',
                stage: route.document === 'history' ? 'effect' : 'signature',
                fixture: route.document === 'neighbor' ? 'FG-1047' : 'FG-1048',
              })}
              pilotHref={pilotHref}
            />
          </div>
          <div hidden={route.section !== 'economics'}>
            <PilotWorksheet caseHref={caseHref} />
          </div>
        </div>
        {route.page === 'release-review' && route.section === 'engineering' && <EngineeringCase />}
        {route.page === 'release-review' && route.section !== 'engineering' && (
          <ReleaseReview
            caseHref="#/case"
            technicalHref={href({ ...route, page: 'technical', fixture: 'FG-1048', packet: 'original', document: 'original', stage: 'signature' })}
          />
        )}
        {route.page === 'technical' && (
          <CaseEvidence
            key={route.packet + route.fixture}
            record={archive}
            packet={route.packet}
            document={route.document}
            fixtureId={route.fixture}
            stage={route.stage}
            onFixture={(fixture) => replace({ fixture })}
            stageHref={(stage) => href({ ...route, stage })}
            caseHref={caseHref}
          />
        )}
      </main>
    </>
  );
}
