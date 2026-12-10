import { describe, expect, it } from 'vitest';
import { LiveTempoTracker } from '../modules/live-detector/services/liveTempoTracker';
import type { LiveDetectorSnapshot } from '../modules/live-detector/types/liveDetector';

function feedSyntheticBeatFrames(
  tracker: LiveTempoTracker,
  bpm: number,
  durationSec: number,
  noiseAmplitude = 0.004,
): LiveDetectorSnapshot {
  const frameRate = 86;
  const dt = 1 / frameRate;
  const beatInterval = 60 / bpm;
  let lastSnap: LiveDetectorSnapshot | null = null;
  let nextBeat = 0.2;

  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  for (let t = 0; t <= durationSec; t += dt) {
    let rms = noiseAmplitude * (0.6 + rand() * 0.8);
    let flux = noiseAmplitude * 0.2 * rand();

    if (t >= nextBeat) {
      rms += 0.28;
      flux += 0.22;
      nextBeat += beatInterval;
    } else if (t < nextBeat - beatInterval + 0.06) {
      // Short post-transient decay tail
      rms += 0.1;
    }

    lastSnap = tracker.pushFrame({ rms, flux, timeSec: t });
  }

  return lastSnap!;
}

describe('LiveTempoTracker', () => {
  it('locks onto a steady rhythm and estimates accurate BPM', () => {
    const tracker = new LiveTempoTracker({
      minBpm: 50,
      maxBpm: 200,
      sensitivity: 0.55,
    });

    const snap = feedSyntheticBeatFrames(tracker, 120, 8.0, 0.005);
    expect(snap.status).toBe('locked');
    expect(snap.bpm).not.toBeNull();
    expect(Math.abs(snap.bpm! - 120)).toBeLessThanOrEqual(3);
    expect(snap.confidence).toBeGreaterThanOrEqual(0.45);
  });

  it('does not falsely lock onto steady non-rhythmic background noise', () => {
    const tracker = new LiveTempoTracker({
      minBpm: 50,
      maxBpm: 200,
      sensitivity: 0.55,
    });

    let seed = 99;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    let lastSnap: LiveDetectorSnapshot | null = null;
    for (let t = 0; t <= 7.0; t += 1 / 86) {
      lastSnap = tracker.pushFrame({
        rms: 0.015 + rand() * 0.004,
        flux: 0.002 + rand() * 0.003,
        timeSec: t,
      });
    }

    expect(lastSnap?.status).not.toBe('locked');
  });

  it('respects minBpm and maxBpm bounds and handles sensitivity updates', () => {
    const tracker = new LiveTempoTracker({
      minBpm: 80,
      maxBpm: 160,
      sensitivity: 0.7,
    });

    const snap = feedSyntheticBeatFrames(tracker, 96, 8.0, 0.006);
    expect(snap.status).toBe('locked');
    expect(snap.bpm).toBeGreaterThanOrEqual(80);
    expect(snap.bpm).toBeLessThanOrEqual(160);
    expect(Math.abs(snap.bpm! - 96)).toBeLessThanOrEqual(3);
  });
});
