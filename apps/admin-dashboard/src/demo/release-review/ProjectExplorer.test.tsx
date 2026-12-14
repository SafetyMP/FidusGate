import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { BusinessCase } from './BusinessCase';
import { areas } from './capabilities';
import { ProjectExplorer } from './ProjectExplorer';

afterEach(cleanup);

function pick(name: string, index: number) {
  fireEvent.change(screen.getByRole('combobox', { name }), { target: { value: String(index) } });
}
function openExplorer() {
  render(<ProjectExplorer />);
  fireEvent.click(screen.getByText(/Explore the full project/));
  return within(screen.getByRole('region', { name: 'Project features' }));
}

it('only offers the project explorer inside Technical and preserves the selected evidence', () => {
  render(<BusinessCase />);
  expect(screen.queryByRole('button', { name: 'Explore 22 features' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Technical · Explore FidusGate' }));
  fireEvent.click(screen.getByRole('button', { name: 'Inspect signatures' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Decision copy' }), {
    target: { value: 'original' },
  });
  expect(screen.queryByRole('region', { name: 'Project features' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Explore 22 features' }));
  pick('Subsystem', 2);
  pick(
    'Feature',
    areas[2].features.findIndex((item) => item.name === 'Sandbox & change review'),
  );
  expect(screen.getByText(/simulated events/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Inspect signatures' }));
  expect(screen.getByRole('combobox', { name: 'Decision copy' })).toHaveValue('original');
  fireEvent.click(screen.getByRole('button', { name: 'Return to dispatch review' }));
  expect(screen.queryByRole('button', { name: 'Explore 22 features' })).toBeNull();
});

it('pairs each feature with implementation, evidence, an inspection and explicit limits', () => {
  const view = openExplorer();
  for (const [i, area] of areas.entries()) {
    pick('Subsystem', i);
    for (const [j, feature] of area.features.entries()) {
      pick('Feature', j);
      expect(view.getByText(feature.behavior)).toBeVisible();
      expect(view.getByText(feature.inspect, { exact: false })).toBeVisible();
      expect(view.getByText(feature.limit, { exact: false })).toBeVisible();
      const links = view.getAllByRole('link');
      const files = [...Object.values(feature.code), ...Object.values(feature.checks)];
      expect(Object.keys(feature.checks).length).toBeGreaterThan(0);
      expect(links.map((a) => a.getAttribute('href'))).toEqual(
        files.map((path) => 'https://github.com/SafetyMP/FidusGate/blob/main/' + path),
      );
      for (const link of links) {
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      }
    }
  }
});

it('checks the reply, submission and coverage boundary combinations with separate inputs', () => {
  const view = openExplorer();
  const result = () => view.getByRole('status').querySelector('code')?.textContent;
  for (const decision of [0, 1, 2]) {
    pick('Daemon decision', decision);
    for (const errors of [0, 1, 2]) {
      pick('Evaluation errors', errors);
      expect(result()).toBe(!decision && !errors ? 'allow' : 'deny');
    }
  }
  pick('Subsystem', 1);
  for (const signed of [0, 1]) {
    pick('Signed decision', signed);
    for (const policy of [0, 1]) {
      pick('Current policy', policy);
      for (const mode of [0, 1]) {
        pick('Admission mode', mode);
        expect(result()).toBe(
          !signed && policy ? 'recordAllowed' : !signed && !mode ? 'reject' : 'recordOnly',
        );
      }
    }
  }
  pick('Feature', 1);
  expect(result()).toBe('verified');
  pick('Legacy rows', 1);
  expect(result()).toBe('unverifiable');
  pick('Checked segment', 1);
  expect(result()).toBe('invalid');
  pick('Legacy rows', 0);
  expect(result()).toBe('invalid');
});
