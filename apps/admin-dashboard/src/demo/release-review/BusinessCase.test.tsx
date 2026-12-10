import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { BusinessCase } from './BusinessCase';

afterEach(cleanup);
it('takes the visitor from the first evidence reveal to a revision-specific note', async () => {
  render(<BusinessCase investigationHref="#/case?section=investigation" />);
  const note = () => screen.getByRole('link', { name: 'Download Maya’s note' });
  expect(screen.queryByRole('link', { name: 'Download Maya’s note' })).toBeNull();
  fireEvent.click(screen.getByText('See what Maya can report'));
  await screen.findByRole('link', { name: 'Download Maya’s note' });
  const body = () => decodeURIComponent(note().getAttribute('href')?.split(',')[1] ?? '');
  expect(body()).toContain('The decision record shows a denial.');
  expect(body()).toContain('The records do not establish independent approval');
  fireEvent.click(screen.getByRole('radio', { name: 'Approval on an earlier version' }));
  expect(body()).toContain('The records do not establish independent approval');
  expect(screen.getByText(/earlier version does not approve this candidate/)).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: 'Approval on this exact version' }));
  expect(body()).toContain('An independent approval is recorded for this version.');
  expect(body()).toContain('The records do not establish that the request caused the file change.');
  expect(body()).toContain('This note is not a release approval.');
});
