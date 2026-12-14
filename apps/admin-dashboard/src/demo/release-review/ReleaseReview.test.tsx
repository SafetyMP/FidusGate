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
  fireEvent.click(screen.getByRole('button', { name: 'Check the evidence for this version' }));
  expect(screen.getByRole('heading', { name: 'Evidence for this revision' })).toHaveFocus();
  expect(
    within(screen.getByRole('row', { name: /request produced this protected change/i })).getByText(
      'Insufficient evidence',
    ),
  ).toBeVisible();
  const note = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Handoff note' });
  expect(note.value).toContain('The decision record shows a denial.');
  expect(note.value).toContain(
    'The records do not establish that the request caused the file change.',
  );
  expect(note.value).toContain('FG-1048/decision');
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
  expect(screen.queryByRole('button', { name: 'Check the evidence for this version' })).toBeNull();
  expect(screen.queryByText(/stop duplicate crew visits/)).toBeNull();
  expect(row().getByText('Insufficient evidence')).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox', { name: /checked who produced the journal/i }));
  expect(screen.queryByRole('link', { name: 'Download review handoff' })).toBeNull();
  submit();
  await screen.findByText('Separate journal / log/8');
  expect(row().getByText('Supported')).toBeVisible();
  const journalCheck = screen.getByRole('checkbox', { name: /checked who produced the journal/i });
  const executionCheck = screen.getByRole('checkbox', { name: /execution\/effect assertions/i });
  fireEvent.click(executionCheck);
  fireEvent.change(screen.getByLabelText('Or paste journal JSON'), {
    target: {
      value: JSON.stringify({
        schema: 'fidusgate.decision-journal.v1',
        producer: 'Replacement journal',
        records: [
          { ...scope, id: 'replacement/8', kind: 'decision', result: 'deny' },
          { ...scope, id: 'observer/1', kind: 'execution', result: 'executed' },
        ],
      }),
    },
  });
  expect(journalCheck).not.toBeChecked();
  expect(executionCheck).not.toBeChecked();
  submit();
  await screen.findByText('Local import · Operator-qualified evidence only');
  expect(row().getByText('Insufficient evidence')).toBeVisible();
  fireEvent.click(journalCheck);
  submit();
  await screen.findByText('Replacement journal / replacement/8');
  expect(screen.queryByText('Decision and execution disagree.')).toBeNull();
  fireEvent.click(executionCheck);
  submit();
  await screen.findByText('Decision and execution disagree.');
  for (const name of ['Download review handoff', 'Download engineering request']) {
    const href = screen.getByRole('link', { name }).getAttribute('href');
    expect(JSON.parse(decodeURIComponent(href?.split(',')[1] ?? '')).followUp).toContain(
      'Ask platform security',
    );
  }
  expect(screen.getByLabelText<HTMLTextAreaElement>('Handoff note').value).toContain(
    'Ask platform security',
  );
  fireEvent.change(screen.getByLabelText('Candidate commit SHA'), {
    target: { value: '3'.repeat(40) },
  });
  expect(journalCheck).not.toBeChecked();
  expect(screen.queryByText('Decision and execution disagree.')).toBeNull();
  fireEvent.change(screen.getByLabelText('Or paste journal JSON'), { target: { value: '{oops' } });
  submit();
  expect(await screen.findByRole('alert')).toHaveTextContent('Evidence is not valid JSON.');
  expect(screen.queryByRole('link', { name: 'Download review handoff' })).toBeNull();
});

it('fills only GitHub scope fields and requires fresh qualification when loading a snapshot', async () => {
  window.history.replaceState(null, '', '/#/release-review');
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  render(<ReceiptConsole />);
  fireEvent.click(screen.getByText('Review your own change'));
  const snapshot = {
    schema: 'fidusgate.github-review.v1',
    pull: {
      number: 7,
      base: { sha: '1'.repeat(40), repo: { full_name: 'example/repo' } },
      head: { sha: '2'.repeat(40) },
      user: { login: 'release-engineer' },
    },
    files: [],
    reviews: [],
  };
  fireEvent.change(screen.getByLabelText('Or paste GitHub JSON'), {
    target: { value: JSON.stringify(snapshot) },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Fill scope from GitHub snapshot' }));
  await screen.findByText(
    'Scope filled. Confirm the revision, protected path, and request reference.',
  );
  expect(screen.getByLabelText('Repository (owner/name)')).toHaveValue('example/repo');
  expect(screen.getByLabelText('Candidate commit SHA')).toHaveValue('2'.repeat(40));
  expect(screen.getByLabelText('Protected file path')).toHaveValue('');
  expect(screen.getByLabelText('Exact request reference')).toHaveValue('');
  expect(screen.getByRole('checkbox', { name: /checked the GitHub snapshot/i })).not.toBeChecked();
});
