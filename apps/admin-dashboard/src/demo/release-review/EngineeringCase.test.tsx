import '@testing-library/jest-dom/vitest';
import { createHash, webcrypto } from 'node:crypto';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ReceiptConsole from '../../ReceiptConsole';
import { engineeringRequest, receiptFingerprint } from './engineering';
import { maya } from './maya';
import { exportHandoff, parseEvidence } from './review';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const receipt = {
  payload: {
    type: 'protectmcp:decision',
    tool_name: 'synthetic_tool',
    issuer_id: 'test-issuer',
    policy_digest: 'cedar',
    issued_at: '2026-12-13T00:00:00Z',
    decision: 'allow',
    reason: 'private text never copied',
    ...maya.scope,
  },
  signature: { alg: 'EdDSA', kid: 'example-key', sig: '0'.repeat(128) },
};

function localFile(body: string) {
  const file = new File([body], 'private-name.json');
  // jsdom does not implement Blob.arrayBuffer in all supported versions.
  file.arrayBuffer = async () => new TextEncoder().encode(body).buffer;
  return file;
}

function panel() {
  return screen.getByRole('region', { name: 'Engineering follow-up' });
}

function openReview(url: string) {
  window.history.replaceState(null, '', url);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  vi.stubGlobal('crypto', webcrypto);
  render(<ReceiptConsole />);
}

it('uses only matching journal rows in the platform exercise', () => {
  const network = vi.spyOn(window, 'fetch');
  openReview('/#/release-review?view=engineering');
  expect(panel()).toHaveTextContent('5 open questions');
  expect(panel()).toHaveTextContent('Fictional example');
  fireEvent.click(screen.getByRole('radio', { name: 'Different request' }));
  expect(panel()).toHaveTextContent('2 journal rows excluded');
  expect(panel()).toHaveTextContent('5 open questions');
  fireEvent.click(screen.getByRole('radio', { name: 'Matching journal' }));
  expect(screen.getByRole('heading', { name: 'A denial matches this request' })).toBeVisible();
  expect(panel()).toHaveTextContent('3 open questions');
  expect(
    Array.from(panel().querySelectorAll('option'))
      .slice(1)
      .map((o) => o.value),
  ).toEqual(['approval', 'execution', 'attribution']);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'execution' } });
  expect(panel()).toHaveTextContent('Execution observer');
  fireEvent.click(screen.getByRole('radio', { name: 'Receipt alone' }));
  expect(panel()).toHaveTextContent('5 open questions');
  expect(network).not.toHaveBeenCalled();
});

it('hashes exact bytes and excludes private fields without accepting the receipt as a journal', async () => {
  vi.stubGlobal('crypto', webcrypto);
  const body = JSON.stringify(receipt);
  const digest = await receiptFingerprint(localFile(body));
  expect(digest).toBe(createHash('sha256').update(body).digest('hex'));
  expect(await receiptFingerprint(localFile(`${body}\n`))).not.toBe(digest);
  const handoff = exportHandoff(maya, true);
  const request = engineeringRequest(handoff, digest);
  expect(request.receiptFile?.sha256).toBe(digest);
  expect(request.outstanding).toEqual(engineeringRequest(handoff).outstanding);
  expect(JSON.stringify(request)).not.toMatch(
    /test-issuer|synthetic_tool|private text|private-name|example-key/,
  );
  expect(() => parseEvidence(body, 'journal')).toThrow(/wrong schema/);
  await expect(receiptFingerprint(localFile('{"payload":{}}'))).rejects.toThrow(
    /gateway tool receipt/,
  );
  await expect(receiptFingerprint(localFile(' '.repeat(262145)))).rejects.toThrow(/256 KiB/);
  vi.stubGlobal('crypto', {});
  await expect(receiptFingerprint(localFile(body))).rejects.toThrow(/HTTPS/);
});

it('leaves all six claims unresolved with a receipt alone and clears the briefing when the text changes', async () => {
  openReview('/#/release-review');
  fireEvent.click(screen.getByText('Review your own change'));
  for (const [name, value] of Object.entries(maya.scope)) {
    const input = document.querySelector(`input[name="${name}"]`);
    if (!input) throw new Error(name);
    fireEvent.change(input, { target: { value } });
  }
  const input = screen.getByLabelText(/Gateway receipt JSON/);
  const changeFile = (body: string) => fireEvent.change(input, { target: { value: body } });
  changeFile(JSON.stringify(receipt));
  const submit = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Assess local evidence' }));
  submit();
  await screen.findByText('Follow up with engineering');
  expect(panel()).toHaveTextContent('6 open questions');
  expect(screen.getByText(/Unverified receipt/)).toBeVisible();
  expect(panel()).toHaveTextContent('Local review');
  changeFile('{}');
  expect(screen.queryByRole('region', { name: 'Engineering follow-up' })).toBeNull();
  submit();
  expect(await screen.findByRole('alert')).toHaveTextContent(/gateway tool receipt/);
  expect(screen.queryByRole('region', { name: 'Engineering follow-up' })).toBeNull();
});
