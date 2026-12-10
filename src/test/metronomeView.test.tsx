import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MetronomeView } from '../modules/metronome/components/MetronomeView';
import { DEFAULT_PREFERENCES } from '../shared/storage/preferencesStore';

describe('MetronomeView UI & Configuration', () => {
  it('updates BPM via step buttons and numeric input with clamping', () => {
    const onUpdateConfig = vi.fn();
    render(
      <MetronomeView
        config={DEFAULT_PREFERENCES.metronome}
        onUpdateConfig={onUpdateConfig}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '+5' }));
    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ bpm: 125 }),
    );

    const numInput = screen.getByLabelText(/metronome bpm numeric input/i);
    fireEvent.change(numInput, { target: { value: '999' } });
    fireEvent.blur(numInput);
    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({ bpm: 300 }),
    );
  });

  it('switches time signatures, displays compound grouping controls, and toggles accents', () => {
    const onUpdateConfig = vi.fn();
    const { rerender } = render(
      <MetronomeView
        config={DEFAULT_PREFERENCES.metronome}
        onUpdateConfig={onUpdateConfig}
      />,
    );

    // Meter controls are tucked into the settings drawer, not the main hero.
    expect(screen.queryByRole('button', { name: '6/8' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /open metronome settings/i }));
    expect(screen.getByRole('dialog', { name: /metronome settings/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '6/8' }));
    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({
        timeSignatureId: '6/8',
        accents: [true, false, false, true, false, false],
      }),
    );

    rerender(
      <MetronomeView
        config={{
          ...DEFAULT_PREFERENCES.metronome,
          timeSignatureId: '6/8',
          accents: [true, false, false, true, false, false],
        }}
        onUpdateConfig={onUpdateConfig}
      />,
    );

    expect(screen.getByRole('button', { name: /dotted quarter/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /beat 2, regular/i }));
    expect(onUpdateConfig).toHaveBeenLastCalledWith(
      expect.objectContaining({
        accents: [true, true, false, true, false, false],
      }),
    );
  });
});
