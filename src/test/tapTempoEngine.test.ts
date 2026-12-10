import { describe, expect, it } from 'vitest';
import {
  createInitialTapState,
  DEFAULT_TAP_CONFIG,
  registerTap,
  resetTapTempo,
  setTapMultiplier,
} from '../modules/tap-tempo/services/tapTempoEngine';

describe('tapTempoEngine', () => {
  it('calculates accurate BPM for consistent tap intervals', () => {
    let state = createInitialTapState();
    const timestamps = [0, 500, 1000, 1500, 2000]; // 120 BPM

    for (const ts of timestamps) {
      state = registerTap(state, ts);
    }

    expect(state.tapCount).toBe(5);
    expect(state.measuredBpm).toBe(120);
    expect(state.displayedBpm).toBe(120);
    expect(state.stability).toBe('steady');
  });

  it('rejects single outlier interval using median filtering', () => {
    let state = createInitialTapState();
    // 500ms = 120 BPM with one missed beat (1000ms) in the middle
    const timestamps = [0, 500, 1000, 2000, 2500, 3000, 3500];

    for (const ts of timestamps) {
      state = registerTap(state, ts);
    }

    expect(state.measuredBpm).toBe(120);
    const rejected = state.recentIntervals.filter((s) => !s.accepted);
    expect(rejected.length).toBe(1);
    expect(rejected[0]?.intervalMs).toBe(1000);
  });

  it('ignores taps faster than maxBpm and micro-bounces', () => {
    let state = createInitialTapState();
    state = registerTap(state, 1000);
    state = registerTap(state, 1040); // micro-bounce < 85ms
    expect(state.tapCount).toBe(1);

    state = registerTap(state, 1150); // 150ms => 400 BPM > 300 maxBpm
    expect(state.tapCount).toBe(1);
    expect(state.lastIgnoredReason).toBe('too-fast');

    state = registerTap(state, 1500); // 500ms from t=1000 => 120 BPM
    expect(state.tapCount).toBe(2);
    expect(state.measuredBpm).toBe(120);
  });

  it('resets automatically after inactivity timeout and handles very slow intervals', () => {
    let state = createInitialTapState();
    state = registerTap(state, 0);
    state = registerTap(state, 500);
    expect(state.measuredBpm).toBe(120);

    // Pause longer than inactivityResetMs (2500ms)
    state = registerTap(state, 4000);
    expect(state.tapCount).toBe(1);
    expect(state.measuredBpm).toBeNull();

    // Very slow interval between maxIntervalMs (2000ms at 30 BPM) and inactivity (2500ms)
    const customConfig = { ...DEFAULT_TAP_CONFIG, minBpm: 40, inactivityResetMs: 3000 };
    state = registerTap(state, 5000, customConfig);
    state = registerTap(state, 6800, customConfig); // 1800ms -> slower than 40 BPM (1500ms)
    expect(state.lastIgnoredReason).toBe('too-slow');
    expect(state.tapCount).toBe(1);
  });

  it('adapts quickly when user switches tempo consistently', () => {
    let state = createInitialTapState();
    // 100 BPM (600ms)
    for (const ts of [0, 600, 1200, 1800]) {
      state = registerTap(state, ts);
    }
    expect(state.measuredBpm).toBe(100);

    // Switch to 150 BPM (400ms)
    for (const ts of [2200, 2600, 3000]) {
      state = registerTap(state, ts);
    }
    expect(state.measuredBpm).toBe(150);
  });

  it('supports x2, /2 multipliers and manual reset', () => {
    let state = createInitialTapState();
    for (const ts of [0, 500, 1000, 1500]) {
      state = registerTap(state, ts);
    }
    expect(state.displayedBpm).toBe(120);

    state = setTapMultiplier(state, 2);
    expect(state.displayedBpm).toBe(240);

    state = setTapMultiplier(state, 0.5);
    expect(state.displayedBpm).toBe(60);

    state = resetTapTempo(state);
    expect(state.tapCount).toBe(0);
    expect(state.displayedBpm).toBeNull();
    expect(state.multiplier).toBe(0.5);
  });
});
