import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App';
import { pwaManifest } from '../pwa/manifest';
import { serviceWorkerController } from '../pwa/serviceWorkerClient';
import { PwaUpdateBanner } from '../shared/components/PwaUpdateBanner';
import { localDb } from '../shared/storage/db';

describe('PWA Manifest, Update Guard & Full Module Navigation', () => {
  beforeEach(async () => {
    window.location.hash = '';
    localDb.resetConnection();
    await localDb.delete('app-preferences-v1');
  });

  it('defines a valid standalone PWA manifest with 192, 512, and maskable icons', () => {
    expect(pwaManifest.name).toBe('BPM Studio');
    expect(pwaManifest.short_name).toBe('BPM Studio');
    expect(pwaManifest.start_url).toBe('/');
    expect(pwaManifest.display).toBe('standalone');
    expect(pwaManifest.orientation).toBe('portrait');
    expect(pwaManifest.theme_color).toBeTruthy();
    expect(pwaManifest.background_color).toBeTruthy();

    const icons = pwaManifest.icons ?? [];
    expect(icons.some((i) => i.sizes === '192x192')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose === 'any')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);
  });

  it('protects active audio sessions from forced reload during PWA updates', () => {
    vi.spyOn(serviceWorkerController, 'getSnapshot').mockReturnValue({
      offlineReady: false,
      needRefresh: true,
      applyUpdate: vi.fn(async () => {}),
    });

    const { rerender } = render(<PwaUpdateBanner isAudioActive={true} />);
    const disabledBtn = screen.getByRole('button', { name: /stop audio to update/i });
    expect(disabledBtn).toBeDisabled();

    rerender(<PwaUpdateBanner isAudioActive={false} />);
    const readyBtn = screen.getByRole('button', { name: /update now/i });
    expect(readyBtn).not.toBeDisabled();

    vi.restoreAllMocks();
  });

  it('navigates across all four live module UIs without placeholders', async () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: /find the pulse/i })).toBeInTheDocument();

    // Metronome
    fireEvent.click(screen.getAllByRole('button', { name: /metronome/i })[0]!);
    expect(screen.getByRole('button', { name: /start metronome/i })).toBeInTheDocument();

    // Tap Tempo
    fireEvent.click(screen.getAllByRole('button', { name: /tap/i })[0]!);
    expect(screen.getByRole('button', { name: /tap tempo pad/i })).toBeInTheDocument();

    // Live Detector
    fireEvent.click(screen.getAllByRole('button', { name: /live/i })[0]!);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /start live detection/i })).toBeInTheDocument();
    });

    // Audio Analyzer
    fireEvent.click(screen.getAllByRole('button', { name: /analyzer/i })[0]!);
    expect(screen.getByRole('button', { name: /choose audio file/i })).toBeInTheDocument();
  });
});
