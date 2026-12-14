import '@testing-library/jest-dom/vitest';
import { webcrypto } from 'node:crypto';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { BusinessCase } from './BusinessCase';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('reconciles the records, routes work and retires the handoff on changed facts', () => {
  render(<BusinessCase />);
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  const count = (n: number) =>
    expect(screen.getByText(`${n} open ${n === 1 ? 'question' : 'questions'}.`)).toBeVisible();
  expect(screen.getByText(/People set its limits/)).toBeVisible();
  expect(screen.getByText(/bundled the fix with new rules/)).toBeVisible();
  press('Trust the team');
  count(5);
  press('Check ALT-42');
  count(5);
  expect(screen.getByText(/Wrong request/)).toBeVisible();
  expect(screen.getByRole('checkbox')).toBeDisabled();
  press('Check FG-1048');
  count(3);
  expect(screen.getByText('Permission denied')).toBeVisible();
  expect(screen.getByText(/disputed permissions into use/)).toBeVisible();
  fireEvent.change(screen.getByRole('slider'), { target: { value: '15' } });
  expect(screen.getByText(/60 dispatcher minutes/)).toBeVisible();
  const approval = screen.getByRole('combobox', { name: 'Second reviewer' });
  fireEvent.change(approval, { target: { value: 'stale' } });
  expect(screen.getByText(/covers an earlier version only/)).toBeVisible();
  fireEvent.change(approval, { target: { value: 'current' } });
  count(2);
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.getByText('Ask the security team to investigate')).toBeVisible();
  count(1);
  press('Brief the next dispatcher');
  expect(screen.getByText(/Allow 60 minutes/)).toBeVisible();
  press('Confirm crew A');
  expect(screen.getByText('Dispatch must call Hill Street.')).toBeVisible();
  expect(screen.getByText(/15 minutes late/)).toBeVisible();
  press('They need the original time');
  expect(screen.getByText(/Switch to crew B/)).toBeVisible();
  press('Wait on both changes');
  expect(screen.getByText(/Budget 60 minutes/)).toBeVisible();
  expect(screen.getByText(/Hill Street 15 minutes behind/)).toBeVisible();
  press('Confirm crew B');
  expect(screen.queryByText(/Switch to crew B/)).toBeNull();
  expect(screen.getByText('Dispatch must call Pier Road.')).toBeVisible();
  expect(screen.getByText(/8 minutes late/)).toBeVisible();
  press('They can wait');
  expect(screen.getByText(/Pier Road accepts 21:08/)).toBeVisible();
  expect(screen.queryByText(/Budget 60 minutes/)).toBeNull();
  press('Request the fix alone');
  expect(screen.getByText(/Get fresh approval/)).toBeVisible();
  expect(screen.getByText(/Pier Road 8 minutes behind/)).toBeVisible();
  const lesson = screen.getByRole('link', { name: /SafetyMP/ });
  expect(lesson).toHaveAttribute(
    'href',
    'https://github.com/SafetyMP/SafetyMP/blob/main/docs/lessons/fidus.md',
  );
  expect(lesson).toHaveAttribute('target', '_blank');
  expect(lesson).toHaveAttribute('rel', 'noopener noreferrer');
  expect(screen.getByText(/records don’t identify who changed/)).toBeVisible();
  fireEvent.change(approval, { target: { value: 'stale' } });
  expect(screen.queryByText(/Get fresh approval/)).toBeNull();
  press('Team’s copy');
  count(5);
  expect(screen.getByRole('checkbox')).not.toBeChecked();
  press('Start over');
  expect(screen.queryByRole('slider')).toBeNull();
  expect(document.querySelector('a[download],input[type="file"]')).toBeNull();
});

it('compares decisions on the same dispute and never transfers the original approval', () => {
  render(<BusinessCase />);
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  press('Separate the decisions');
  expect(screen.queryByLabelText('Morning proposal')).toBeNull();
  press('Check FG-1048');
  const proposal = screen.getByRole('combobox', { name: 'Morning proposal' });
  expect(screen.getByText('Maya can consider the fix alone')).toBeVisible();
  press('Trust the team');
  expect(screen.getByText('One disputed change would go live')).toBeVisible();
  press('Hold both changes');
  expect(screen.getByText('Ready but delayed')).toBeVisible();
  fireEvent.change(proposal, { target: { value: 'old' } });
  expect(screen.getByText('Neither change is ready')).toBeVisible();
  press('Separate the decisions');
  fireEvent.change(screen.getByRole('combobox', { name: 'Second reviewer' }), {
    target: { value: 'current' },
  });
  expect(screen.getByText(/Yesterday’s approval covered different work/)).toBeVisible();
  fireEvent.change(proposal, { target: { value: 'bundled' } });
  expect(screen.getByText(/new proposal still changes/)).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox'));
  press('Leave it with dispatch');
  press('Brief the next dispatcher');
  expect(screen.getByText(/Nobody qualified/)).toBeVisible();
  press('Assign security');
  expect(screen.queryByText(/Nobody qualified/)).toBeNull();
  expect(screen.getByText('Security assigned')).toBeVisible();
  press('Brief the next dispatcher');
  expect(screen.getByText(/Security has the conflict/)).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.queryByText(/Security has the conflict/)).toBeNull();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(screen.getByText('Needs an owner')).toBeVisible();
  press('Team’s copy');
  expect(screen.queryByLabelText('Morning proposal')).toBeNull();
});

it('traces the two actual signature checks to current browser and gateway sources', async () => {
  vi.stubGlobal('crypto', webcrypto);
  render(<BusinessCase />);
  const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  expect(screen.queryByRole('complementary', { name: 'Signature source trace' })).toBeNull();
  press('Technical · Explore FidusGate');
  press('Inspect signatures');
  const trace = screen.getByRole('complementary', { name: 'Signature source trace' });
  const root = 'https://github.com/SafetyMP/FidusGate';
  const files = [
    'apps/admin-dashboard/src/demo/caseRecords.ts',
    'apps/admin-dashboard/src/demo/index.ts',
    'apps/admin-dashboard/src/demo/receiptClaims.ts',
    'apps/admin-dashboard/src/demo/index.test.ts',
    'apps/secure-gateway/src/mcp-server.ts',
    'packages/crypto-utils/src/index.ts',
    'packages/crypto-utils/src/crypto.test.ts',
    'apps/admin-dashboard/src/demo/release-review/review.ts',
    'apps/admin-dashboard/src/demo/release-review/review.test.ts',
  ];
  const links = within(trace).getAllByRole('link');
  expect(links.map((a) => a.getAttribute('href'))).toEqual([
    root,
    ...files.map((f) => root + '/blob/main/' + f),
  ]);
  for (const a of links) {
    expect(a).toHaveAttribute('target', '_blank');
    expect(a).toHaveAttribute('rel', 'noopener noreferrer');
  }
  expect(trace).toHaveTextContent('conflictingCopies = unchecked');
  press('Compare signed copies');
  expect(await within(trace).findByText('conflictingCopies = true')).toBeVisible();
  expect(trace).toHaveTextContent('copy allow → invalid');
  expect(trace).toHaveTextContent('archive deny → valid');
  fireEvent.change(screen.getByRole('combobox', { name: 'Decision copy' }), {
    target: { value: 'original' },
  });
  expect(trace).toHaveTextContent('conflictingCopies = unchecked');
  press('Compare signed copies');
  expect(await within(trace).findByText('conflictingCopies = false')).toBeVisible();
  expect(trace).toHaveTextContent('copy deny → valid');
  press('Return to dispatch review');
  expect(trace).not.toBeInTheDocument();
});

it('does not present an unsupported browser check as a cleared conflict', async () => {
  vi.stubGlobal('crypto', {});
  render(<BusinessCase />);
  fireEvent.click(screen.getByRole('button', { name: 'Technical · Explore FidusGate' }));
  fireEvent.click(screen.getByRole('button', { name: 'Inspect signatures' }));
  fireEvent.click(screen.getByRole('button', { name: 'Compare signed copies' }));
  expect(await screen.findByText('copy allow → unsupported')).toBeVisible();
  expect(screen.getByText('conflictingCopies = unchecked')).toBeVisible();
});
