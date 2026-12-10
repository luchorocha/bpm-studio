import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../app/App';
import { localDb } from '../shared/storage/db';

describe('App Shell & Navigation', () => {
  beforeEach(async () => {
    window.location.hash = '';
    localDb.resetConnection();
    await localDb.delete('app-preferences-v1');
  });

  it('renders all four modules and switches routes cleanly', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByRole('heading', { name: 'BPM Studio' })).toBeInTheDocument();

    const tapButtons = screen.getAllByRole('button', { name: /tap/i });
    await user.click(tapButtons[0]!);

    expect(screen.getByRole('heading', { name: 'Tap Tempo' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/tap');

    const analyzerButtons = screen.getAllByRole('button', { name: /analyzer/i });
    await user.click(analyzerButtons[0]!);
    expect(screen.getByRole('heading', { name: 'Audio Analyzer' })).toBeInTheDocument();
  });

  it('toggles theme and updates document data-theme attribute', async () => {
    const user = userEvent.setup();
    render(<App />);

    const themeBtn = screen.getByRole('button', { name: /switch to light theme/i });
    await user.click(themeBtn);

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });
  });
});
