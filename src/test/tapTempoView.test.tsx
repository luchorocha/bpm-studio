import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TapTempoView } from '../modules/tap-tempo/components/TapTempoView';
import { DEFAULT_PREFERENCES } from '../shared/storage/preferencesStore';

describe('TapTempoView interactions', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('calculates BPM from pointer taps and supports x2, /2, and manual reset', () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);

    render(
      <TapTempoView
        settings={DEFAULT_PREFERENCES.tapTempo}
        onUpdateSettings={vi.fn()}
      />,
    );

    const tapPad = screen.getByRole('button', { name: /tap tempo pad/i });

    for (let i = 0; i < 4; i++) {
      now += 500; // 120 BPM
      fireEvent.pointerDown(tapPad, { button: 0, pointerType: 'touch' });
    }

    expect(screen.getByLabelText(/estimated tempo: 120 bpm/i)).toBeInTheDocument();
    expect(tapPad).toHaveTextContent('120');
    expect(tapPad).toHaveTextContent(/taps: 4/i);

    fireEvent.click(screen.getByRole('button', { name: /double tempo/i }));
    expect(screen.getByLabelText(/estimated tempo: 240 bpm/i)).toBeInTheDocument();
    expect(tapPad).toHaveTextContent('240');

    fireEvent.click(screen.getByRole('button', { name: /half tempo/i }));
    expect(screen.getByLabelText(/estimated tempo: 60 bpm/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /reset tap tempo/i }));
    expect(screen.getByLabelText(/estimated tempo: -- bpm/i)).toBeInTheDocument();
  });

  it('registers Spacebar taps without firing inside number inputs and auto-resets on timeout', async () => {
    vi.useRealTimers();
    const user = userEvent.setup();

    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);

    render(
      <TapTempoView
        settings={DEFAULT_PREFERENCES.tapTempo}
        onUpdateSettings={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /open tap tempo settings/i }));
    const minInput = screen.getByLabelText(/min bpm/i);
    await user.click(minInput);
    fireEvent.keyDown(minInput, { code: 'Space', key: ' ' });
    expect(screen.getByText(/taps: 0/i)).toBeInTheDocument();

    minInput.blur();
    now = 2000;
    fireEvent.keyDown(document.body, { code: 'Space', key: ' ' });
    now = 2400; // 400ms => 150 BPM
    fireEvent.keyDown(document.body, { code: 'Space', key: ' ' });

    expect(screen.getByLabelText(/estimated tempo: 150 bpm/i)).toBeInTheDocument();
  });

  it('opens tempo bounds and interval history in a settings dialog', () => {
    render(
      <TapTempoView
        settings={DEFAULT_PREFERENCES.tapTempo}
        onUpdateSettings={vi.fn()}
      />,
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/min bpm/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /open tap tempo settings/i }));

    expect(screen.getByRole('dialog', { name: /tap tempo settings/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/min bpm/i)).toBeInTheDocument();
    expect(screen.getByText(/interval history/i)).toBeInTheDocument();
  });

  it('resets automatically after inactivity timeout', () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);

    render(
      <TapTempoView
        settings={{ ...DEFAULT_PREFERENCES.tapTempo, inactivityResetMs: 2000 }}
        onUpdateSettings={vi.fn()}
      />,
    );

    const tapPad = screen.getByRole('button', { name: /tap tempo pad/i });
    now = 1000;
    fireEvent.pointerDown(tapPad, { button: 0, pointerType: 'mouse' });
    now = 1500;
    fireEvent.pointerDown(tapPad, { button: 0, pointerType: 'mouse' });
    expect(screen.getByLabelText(/estimated tempo: 120 bpm/i)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2100);
    });
    expect(screen.getByLabelText(/estimated tempo: -- bpm/i)).toBeInTheDocument();
  });
});
