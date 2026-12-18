import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LandingPage } from '../app/LandingPage';

describe('Landing page', () => {
  it('explains manual installation options when the browser has no install prompt', () => {
    render(
      <LandingPage
        canInstall={false}
        isInstalled={false}
        onInstall={vi.fn()}
        onSelectModule={vi.fn()}
      />,
    );

    expect(screen.getByRole('link', { name: /install on this device/i })).toHaveAttribute('href', '#install-guide');
    expect(screen.getByRole('heading', { name: 'iPhone or iPad' })).toBeInTheDocument();
    expect(screen.getByText(/open this page in Safari/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Android' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Desktop' })).toBeInTheDocument();
    expect(screen.getByText(/audio files and microphone input are processed on your device/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /audio analyzer/i })).toBeInTheDocument();
  });

  it('uses the browser install prompt when available and keeps direct tool navigation', () => {
    const onInstall = vi.fn();
    const onSelectModule = vi.fn();
    render(
      <LandingPage
        canInstall
        isInstalled={false}
        onInstall={onInstall}
        onSelectModule={onSelectModule}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Install BPM Studio' }));
    fireEvent.click(screen.getByRole('button', { name: /tap tempo/i }));

    expect(onInstall).toHaveBeenCalledOnce();
    expect(onSelectModule).toHaveBeenCalledWith('tap');
  });
});
