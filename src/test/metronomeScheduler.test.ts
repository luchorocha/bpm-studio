import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MetronomeScheduler } from '../modules/metronome/audio/metronomeScheduler';
import {
  clampMetronomeBpm,
  getStepDurationSeconds,
  getTimeSignature,
  TIME_SIGNATURES,
} from '../modules/metronome/services/timeSignatures';
import { DEFAULT_PREFERENCES } from '../shared/storage/preferencesStore';

function createMockAudioContext(initialTime = 1.0) {
  const scheduledStarts: Array<{ when: number; freq: number; gain: number }> = [];
  let currentState: AudioContextState = 'running';
  const listeners = new Map<string, Set<() => void>>();

  const ctx = {
    get currentTime() {
      return initialTime;
    },
    set currentTime(val: number) {
      initialTime = val;
    },
    sampleRate: 44100,
    get state() {
      return currentState;
    },
    set state(val: AudioContextState) {
      currentState = val;
    },
    destination: {},
    createGain: () => {
      const gainObj = {
        value: 1,
        setValueAtTime: vi.fn((v: number) => {
          gainObj.value = v;
        }),
        setTargetAtTime: vi.fn((v: number) => {
          gainObj.value = v;
        }),
        linearRampToValueAtTime: vi.fn((v: number) => {
          gainObj.value = v;
        }),
        exponentialRampToValueAtTime: vi.fn(),
      };
      return {
        gain: gainObj,
        context: null as unknown as AudioContext,
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    },
    createOscillator: () => {
      let freqVal = 440;
      const node = {
        type: 'sine' as OscillatorType,
        frequency: {
          setValueAtTime: vi.fn((f: number) => {
            freqVal = f;
          }),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
        onended: null as (() => void) | null,
        start: vi.fn((when = 0) => {
          scheduledStarts.push({ when, freq: freqVal, gain: 1 });
        }),
        stop: vi.fn(),
      };
      return node;
    },
    createBuffer: vi.fn((_c: number, len: number) => ({
      getChannelData: () => new Float32Array(len),
    })),
    createBufferSource: vi.fn(() => ({
      buffer: null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      onended: null,
      start: vi.fn(),
      stop: vi.fn(),
    })),
    createBiquadFilter: vi.fn(() => ({
      type: 'bandpass',
      frequency: { setValueAtTime: vi.fn() },
      Q: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    resume: vi.fn(async () => {
      currentState = 'running';
    }),
    suspend: vi.fn(async () => {
      currentState = 'suspended';
    }),
    addEventListener: vi.fn((type: string, cb: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(cb);
    }),
    removeEventListener: vi.fn((type: string, cb: () => void) => {
      listeners.get(type)?.delete(cb);
    }),
    emitStateChange: (nextState: AudioContextState) => {
      currentState = nextState;
      listeners.get('statechange')?.forEach((cb) => cb());
    },
  };

  return {
    ctx: ctx as unknown as AudioContext & {
      currentTime: number;
      emitStateChange: (s: AudioContextState) => void;
    },
    scheduledStarts,
  };
}

describe('timeSignatures & BPM calculations', () => {
  it('supports all 8 time signatures with expected accent defaults', () => {
    expect(TIME_SIGNATURES.map((t) => t.id)).toEqual([
      '2/4',
      '3/4',
      '4/4',
      '5/4',
      '6/8',
      '7/8',
      '9/8',
      '12/8',
    ]);
    expect(getTimeSignature('6/8').defaultAccents).toEqual([
      true,
      false,
      false,
      true,
      false,
      false,
    ]);
    expect(clampMetronomeBpm(10)).toBe(30);
    expect(clampMetronomeBpm(500)).toBe(300);
  });

  it('computes exact step durations for simple and compound meters', () => {
    expect(getStepDurationSeconds(120, getTimeSignature('4/4'), 'dotted-quarter')).toBeCloseTo(
      0.5,
      6,
    );
    expect(getStepDurationSeconds(120, getTimeSignature('6/8'), 'dotted-quarter')).toBeCloseTo(
      0.5 / 3,
      6,
    );
    expect(getStepDurationSeconds(120, getTimeSignature('6/8'), 'eighth')).toBeCloseTo(0.5, 6);
  });
});

describe('MetronomeScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('schedules precise Web Audio timestamps at 120 BPM with subdivisions', async () => {
    const { ctx, scheduledStarts } = createMockAudioContext(10.0);
    const scheduler = new MetronomeScheduler({
      ...DEFAULT_PREFERENCES.metronome,
      bpm: 120,
      timeSignatureId: '4/4',
      subdivision: 'eighth', // 250ms per eighth step
      soundType: 'high-click',
    });

    await scheduler.start(ctx);
    // Initial scheduleLookahead schedules [10.03 .. 10.12] -> 10.03
    // Advance AudioContext clock and interval to cover 1 second
    for (let step = 0; step < 10; step++) {
      ctx.currentTime += 0.1;
      vi.advanceTimersByTime(100);
    }

    expect(scheduledStarts.length).toBeGreaterThanOrEqual(4);
    expect(scheduledStarts[0]!.when).toBeCloseTo(10.03, 5);
    expect(scheduledStarts[1]!.when).toBeCloseTo(10.28, 5);
    expect(scheduledStarts[2]!.when).toBeCloseTo(10.53, 5);
    expect(scheduledStarts[3]!.when).toBeCloseTo(10.78, 5);

    scheduler.dispose();
  });

  it('handles count-in and fixed measure playback, then stops cleanly', async () => {
    const { ctx, scheduledStarts } = createMockAudioContext(0);
    const onComplete = vi.fn();
    const scheduler = new MetronomeScheduler(
      {
        ...DEFAULT_PREFERENCES.metronome,
        bpm: 120,
        timeSignatureId: '2/4',
        accents: [true, false],
        subdivision: 'quarter',
        countInMeasures: 1,
        fixedMeasures: 1,
      },
      { onComplete },
    );

    await scheduler.start(ctx);
    // Total beats: 2 count-in + 2 main = 4 beats at 0.5s each (0.03, 0.53, 1.03, 1.53)
    for (let i = 0; i < 25; i++) {
      ctx.currentTime += 0.1;
      vi.advanceTimersByTime(100);
    }

    expect(scheduledStarts).toHaveLength(4);
    expect(scheduler.getIsPlaying()).toBe(false);
    expect(onComplete).toHaveBeenCalledTimes(1);
    scheduler.dispose();
  });

  it('applies live BPM updates and prevents duplicate schedulers on repeated start/stop', async () => {
    const { ctx, scheduledStarts } = createMockAudioContext(0);
    const scheduler = new MetronomeScheduler({
      ...DEFAULT_PREFERENCES.metronome,
      bpm: 120,
      timeSignatureId: '4/4',
      subdivision: 'quarter',
    });

    await scheduler.start(ctx);
    scheduledStarts.length = 0;
    await scheduler.start(ctx); // restarting must stop prior loop
    expect(scheduledStarts).toHaveLength(1); // Only beat 1 of new run scheduled at t=0.03

    scheduler.updateConfig({
      ...DEFAULT_PREFERENCES.metronome,
      bpm: 60, // 1.0s per beat
      timeSignatureId: '4/4',
      subdivision: 'quarter',
    });

    // Advance past 0.53 (would have been beat 2 at 120 BPM) -> beat 2 at 120 BPM WAS scheduled from 0.03+0.5?
    // Actually at t=0 only 0.03 was in [0, 0.12], so next step uses 0.5s (at 120) OR wait:
    // beat 0 used 120 BPM (0.5s), so beat 1 is at 0.53, and beat 1 uses updated 60 BPM (1.0s) -> beat 2 at 1.53!
    for (let i = 0; i < 16; i++) {
      ctx.currentTime += 0.1;
      vi.advanceTimersByTime(100);
    }

    expect(scheduledStarts[0]!.when).toBeCloseTo(0.03, 4);
    expect(scheduledStarts[1]!.when).toBeCloseTo(0.53, 4);
    expect(scheduledStarts[2]!.when).toBeCloseTo(1.53, 4);

    scheduler.stop();
    const countAfterStop = scheduledStarts.length;
    ctx.currentTime += 1.0;
    vi.advanceTimersByTime(1000);
    expect(scheduledStarts.length).toBe(countAfterStop);
    scheduler.dispose();
  });

  it('reports AudioContext suspension interruption state', async () => {
    const { ctx } = createMockAudioContext(0);
    const states: boolean[] = [];
    const scheduler = new MetronomeScheduler(DEFAULT_PREFERENCES.metronome, {
      onStateChange: (s) => states.push(s.interruptedByBrowser),
    });

    await scheduler.start(ctx);
    ctx.emitStateChange('suspended');

    expect(states).toContain(true);
    scheduler.dispose();
  });
});
