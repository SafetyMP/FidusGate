import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ReceiptConsole from '../../ReceiptConsole';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it('opens Maya’s revision-scoped review and exports an unresolved handoff without a gateway', () => {
  window.history.replaceState(null, '', '/#/release-review');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  const network = vi.spyOn(window, 'fetch');
  render(<ReceiptConsole />);
  expect(screen.getByRole('heading', { name: 'Review a protected change' })).toBeVisible();
  expect(
    within(screen.getByRole('row', { name: /request produced this protected change/i })).getByText(
      'Insufficient evidence',
    ),
  ).toBeVisible();
  const link = screen.getByRole('link', { name: 'Download review handoff' });
  const encoded = link.getAttribute('href')?.split(',')[1];
  expect(encoded).toBeTruthy();
  const handoff = JSON.parse(decodeURIComponent(encoded ?? ''));
  expect(handoff).toMatchObject({
    mode: 'synthetic',
    releaseDecision: 'not made by FidusGate',
    scope: { path: 'policy.cedar', request: 'FG-1048' },
  });
  expect(network).not.toHaveBeenCalled();
});

it('checks local imports only after qualification and stops showing a handoff after evidence changes', async () => {
  window.history.replaceState(null, '', '/#/release-review');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  render(<ReceiptConsole />);
  fireEvent.click(screen.getByText('Review your own change'));
  const scope = {
    repo: 'example/repo',
    pr: 7,
    base: '1'.repeat(40),
    head: '2'.repeat(40),
    path: 'policy.cedar',
    request: 'REQ-7',
  };
  for (const [label, value] of Object.entries({
    'Repository (owner/name)': scope.repo,
    'Pull request number': scope.pr,
    'Base commit SHA': scope.base,
    'Candidate commit SHA': scope.head,
    'Protected file path': scope.path,
    'Exact request reference': scope.request,
  })) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.change(screen.getByLabelText('Or paste journal JSON'), {
    target: {
      value: JSON.stringify({
        schema: 'fidusgate.decision-journal.v1',
        producer: 'Separate journal',
        records: [{ ...scope, id: 'log/8', kind: 'decision', result: 'allow' }],
      }),
    },
  });
  const submit = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Assess local evidence' }));
  submit();
  const row = () => within(screen.getByRole('row', { name: /recorded decision allowed/i }));
  await screen.findByText('Local import · Operator-qualified evidence only');
  expect(row().getByText('Insufficient evidence')).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox', { name: /checked who produced the journal/i }));
  expect(screen.queryByRole('link', { name: 'Download review handoff' })).toBeNull();
  submit();
  await screen.findByText('Separate journal / log/8');
  expect(row().getByText('Supported')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Or paste journal JSON'), { target: { value: '{oops' } });
  submit();
  expect(await screen.findByRole('alert')).toHaveTextContent('Evidence is not valid JSON.');
  expect(screen.queryByRole('link', { name: 'Download review handoff' })).toBeNull();
});
