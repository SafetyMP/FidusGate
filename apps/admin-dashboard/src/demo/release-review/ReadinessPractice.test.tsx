import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { readinessSummary } from '../../lib/readiness';
import { BusinessCase } from './BusinessCase';
import { practiceReport } from './ReadinessPractice';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const role = (value: string) =>
  fireEvent.change(screen.getByLabelText('Practice role'), { target: { value } });
const evidence = () => {
  fireEvent.click(screen.getByLabelText('Schema tests confirm the API change'));
  fireEvent.click(screen.getByLabelText('Security audit passed'));
};

it('keeps delivery evidence, remaining budget and sandbox controls independent', () => {
  for (const schema of [false, true]) {
    for (const audit of [false, true]) {
      for (const cost of [0, 300, 900]) {
        for (const extension of ['none', 'pending', 'rejected', 'approved'] as const) {
          for (const paused of [false, true]) {
            const { report } = practiceReport(schema, audit, cost, extension, paused);
            const result = readinessSummary(report);
            const pass =
              schema && audit && (cost === 300 || (cost === 900 && extension === 'approved'));
            expect(result.commit).toBe(pass ? 'Passing' : 'Review needed');
            expect(result.breaker).toBe(paused);
            expect(report.gates.ibp.budget_remaining_tokens).toBe(
              Math.max(0, 600 - cost + (extension === 'approved' ? 300 : 0)),
            );
          }
        }
      }
    }
  }
});

it('practices the budget handoff without a session and masks admin history on every role change', () => {
  const requests = vi.fn();
  vi.stubGlobal('fetch', requests);
  render(<BusinessCase />);
  press('Hold both changes');
  press('Check FG-1048');
  expect(screen.queryByText(/REQ-42 ·/)).toBeNull();
  press('Technical · Explore FidusGate');
  const view = within(screen.getByRole('region', { name: 'Readiness practice' }));
  evidence();
  press('Detailed · 900 tokens');
  expect(view.getByText(/300 over budget/)).toBeVisible();
  press('Request 300 more tokens');
  role('auditor');
  expect(view.queryByRole('button', { name: 'Approve 300 tokens' })).toBeNull();
  expect(view.queryByRole('button', { name: 'Review masked history' })).toBeNull();
  role('admin');
  press('Approve 300 tokens');
  expect(view.getByText('Commit prerequisites · Passing')).toBeVisible();
  expect(view.getByText('Sandbox · Paused')).toBeVisible();
  press('Review masked history');
  expect(view.getByText(/Runner H••47/)).toBeVisible();
  role('auditor');
  expect(view.queryByText(/Runner H••47/)).toBeNull();
  role('admin');
  expect(view.queryByText(/Runner H••47/)).toBeNull();
  press('Practice reviews');
  expect(screen.getByRole('link', { name: 'Compare journals' })).toHaveAttribute(
    'href',
    '#/release-review?view=engineering',
  );
  press('Return to dispatch review');
  expect(screen.getByText('Permission denied')).toBeVisible();
  press('Technical · Explore FidusGate');
  press('Agent readiness');
  expect(view.getByText('Budget request · approved')).toBeVisible();
  press('Reset practice');
  expect(view.getByText('Commit prerequisites · Review needed')).toBeVisible();
  expect(screen.getByLabelText('Practice role')).toHaveValue('developer');
  expect(requests).not.toHaveBeenCalled();
});

it('compares a rejected request with a smaller plan, without changing executive facts', () => {
  render(<BusinessCase />);
  press('Technical · Explore FidusGate');
  evidence();
  press('Detailed · 900 tokens');
  press('Request 300 more tokens');
  role('admin');
  press('Reject increase');
  expect(screen.getByText('Budget request · rejected')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Approve 300 tokens' })).toBeNull();
  press('Reset practice');
  role('auditor');
  expect(screen.queryByRole('button', { name: 'Brief · 300 tokens' })).toBeNull();
  role('developer');
  press('Brief · 300 tokens');
  evidence();
  expect(screen.getByText('Commit prerequisites · Passing')).toBeVisible();
  fireEvent.click(screen.getByLabelText('Sandbox breaker reported active'));
  expect(screen.getByText(/Every tool call still needs/)).toBeVisible();
  fireEvent.click(screen.getByLabelText('Security audit passed'));
  expect(screen.getByText('Commit prerequisites · Review needed')).toBeVisible();
  press('Return to dispatch review');
  expect(screen.getByText('Which changes can move forward?')).toBeVisible();
});
