import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { AppShell } from '../app/layouts/AppShell';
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
    expect(screen.getByRole('heading', { name: /find the pulse/i })).toBeInTheDocument();

    const tapButtons = screen.getAllByRole('button', { name: /tap/i });
    await user.click(tapButtons[0]!);

    expect(screen.getByRole('heading', { name: 'Tap Tempo' })).toBeInTheDocument();
    expect(window.location.hash).toBe('#/tap');

    const analyzerButtons = screen.getAllByRole('button', { name: /analyzer/i });
    await user.click(analyzerButtons[0]!);
    expect(screen.getByRole('heading', { name: 'Audio Analyzer' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'BPM Studio home' }));
    expect(screen.getByRole('heading', { name: /find the pulse/i })).toBeInTheDocument();
  });

  it('opens the last-used tool instead of the landing page in a standalone PWA', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true })));
    try {
      render(<App />);

      expect(screen.getByRole('button', { name: /start metronome/i })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: /find the pulse/i })).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('toggles theme from the header burger menu and updates document data-theme attribute', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.queryByRole('menuitem', { name: /switch to light theme/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /open menu/i }));
    const themeBtn = screen.getByRole('menuitem', { name: /switch to light theme/i });
    await user.click(themeBtn);

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    });
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('shows network status and install action inside burger menu and closes on Escape or outside click', async () => {
    const user = userEvent.setup();
    const onInstall = vi.fn();

    render(
      <AppShell
        activeModule="tap"
        onSelectModule={vi.fn()}
        theme="dark"
        onToggleTheme={vi.fn()}
        isOnline={false}
        canInstall
        onInstall={onInstall}
      >
        <div>Content</div>
      </AppShell>,
    );

    const menuButton = screen.getByRole('button', { name: /open menu/i });
    await user.click(menuButton);

    expect(screen.getByLabelText(/network status: offline mode active/i)).toBeInTheDocument();
    const installBtn = screen.getByRole('menuitem', { name: /install bpm studio app/i });
    expect(installBtn).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /open menu/i }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /open menu/i }));
    await user.click(screen.getByRole('menuitem', { name: /install bpm studio app/i }));
    expect(onInstall).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
