import { describe, expect, it } from 'vitest';
import { LiveTempoTracker } from '../modules/live-detector/services/liveTempoTracker';
import type { LiveDetectorSnapshot } from '../modules/live-detector/types/liveDetector';

function feedSyntheticBeatFrames(
  tracker: LiveTempoTracker,
  bpm: number,
  durationSec: number,
  noiseAmplitude = 0.004,
  options: {
    accented?: boolean;
    jitteredFrames?: boolean;
    timingJitter?: number;
    doubleHits?: boolean;
  } = {},
): LiveDetectorSnapshot {
  const frameRate = 86;
  const baseDt = 1 / frameRate;
  const beatInterval = 60 / bpm;
  let lastSnap: LiveDetectorSnapshot | null = null;
  let nextBeat = 0.2;
  let doubleHitAt = -1;
  let beatCount = 0;

  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  for (let t = 0; t <= durationSec;) {
    let rms = noiseAmplitude * (0.6 + rand() * 0.8);
    let flux = noiseAmplitude * 0.2 * rand();

    if (t >= nextBeat || (doubleHitAt >= 0 && t >= doubleHitAt)) {
      const isDoubleHit = doubleHitAt >= 0 && t >= doubleHitAt;
      const accent = options.accented && beatCount % 4 === 0;
      rms += isDoubleHit ? 0.12 : accent ? 0.36 : 0.28;
      flux += isDoubleHit ? 0.07 : accent ? 0.3 : 0.22;
      if (isDoubleHit) {
        doubleHitAt = -1;
      } else {
        beatCount += 1;
        if (options.doubleHits) doubleHitAt = nextBeat + 0.045;
        const beatJitter = options.timingJitter ? (rand() - 0.5) * options.timingJitter : 0;
        nextBeat += beatInterval * (1 + beatJitter);
      }
    } else if (t < nextBeat - beatInterval + 0.06) {
      // Short post-transient decay tail
      rms += 0.1;
    }

    lastSnap = tracker.pushFrame({ rms, flux, timeSec: t });
    const frameJitter = options.jitteredFrames ? (rand() - 0.5) * 0.55 : 0;
    t += baseDt * (1 + frameJitter);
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

  it.each([180, 220, 240, 260])(
    'locks regular %i BPM pulses without a half-time interpretation',
    (bpm) => {
      const tracker = new LiveTempoTracker({ minBpm: 50, maxBpm: 260, sensitivity: 0.55 });
      const snap = feedSyntheticBeatFrames(tracker, bpm, 5.6, 0.004);

      expect(snap.status).toBe('locked');
      expect(snap.bpm).not.toBeNull();
      expect(Math.abs(snap.bpm! - bpm)).toBeLessThanOrEqual(4);
    },
  );

  it('holds fast tempo through accents, mild timing jitter, low noise, and double hits', () => {
    const tracker = new LiveTempoTracker({ minBpm: 50, maxBpm: 260, sensitivity: 0.58 });
    const snap = feedSyntheticBeatFrames(tracker, 220, 5.8, 0.0025, {
      accented: true,
      timingJitter: 0.025,
      doubleHits: true,
    });

    expect(snap.status).toBe('locked');
    expect(snap.bpm).not.toBeNull();
    expect(Math.abs(snap.bpm! - 220)).toBeLessThanOrEqual(5);
  });

  it('resamples irregular analysis-frame timing before estimating tempo', () => {
    const tracker = new LiveTempoTracker({ minBpm: 50, maxBpm: 260, sensitivity: 0.55 });
    const snap = feedSyntheticBeatFrames(tracker, 240, 5.8, 0.004, { jitteredFrames: true });

    expect(snap.status).toBe('locked');
    expect(snap.bpm).not.toBeNull();
    expect(Math.abs(snap.bpm! - 240)).toBeLessThanOrEqual(4);
  });

  it('does not force a lock for sparse, ambiguous half-time rhythm', () => {
    const tracker = new LiveTempoTracker({ minBpm: 50, maxBpm: 260, sensitivity: 0.55 });
    // Four isolated pulses do not establish whether the listener perceives 55, 110,
    // or a missing-beat pattern, so the tracker should retain low confidence.
    const snap = feedSyntheticBeatFrames(tracker, 55, 4.2, 0.004);

    expect(snap.status).not.toBe('locked');
  });
});
