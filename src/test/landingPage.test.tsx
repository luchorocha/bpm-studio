import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LandingPage } from '../app/LandingPage';

describe('Landing page', () => {
  it('shows iOS home-screen installation steps when no prompt is available', () => {
    render(
      <LandingPage
        canInstall={false}
        isInstalled={false}
        supportsAppleHomeScreenInstall
        onInstall={vi.fn()}
        onSelectModule={vi.fn()}
      />,
    );

    expect(screen.getByRole('link', { name: /add to home screen/i })).toHaveAttribute('href', '#install-guide');
    expect(screen.getByRole('heading', { name: 'iPhone or iPad' })).toBeInTheDocument();
    expect(screen.getByText(/in Safari, tap Share/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Android' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Desktop' })).not.toBeInTheDocument();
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
        supportsAppleHomeScreenInstall={false}
        onInstall={onInstall}
        onSelectModule={onSelectModule}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Install BPM Studio' }));
    fireEvent.click(screen.getByRole('button', { name: /tap tempo/i }));

    expect(onInstall).toHaveBeenCalledOnce();
    expect(onSelectModule).toHaveBeenCalledWith('tap');
    expect(screen.getByText(/your browser supports PWA installation/i)).toBeInTheDocument();
  });

  it('does not offer installation when this browser has no install path', () => {
    render(
      <LandingPage
        canInstall={false}
        isInstalled={false}
        supportsAppleHomeScreenInstall={false}
        onInstall={vi.fn()}
        onSelectModule={vi.fn()}
      />,
    );

    expect(screen.queryByRole('link', { name: /install|add to home screen/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /explore the tools/i })).toBeInTheDocument();
    expect(screen.getByText(/does not currently offer an installation option/i)).toBeInTheDocument();
  });
});
