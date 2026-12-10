import { describe, expect, it } from 'vitest';
import { analyzeTempoFromPcm } from '../modules/audio-analyzer/algorithms/tempoEstimator';

function synthesizeDrumGroove(
  bpm: number,
  durationSec: number,
  sampleRate = 11025,
  introSilenceSec = 0,
): Float32Array {
  const totalSamples = Math.floor(durationSec * sampleRate);
  const pcm = new Float32Array(totalSamples);
  const beatSec = 60 / bpm;

  // Deterministic pseudo-random generator for snare/hat noise bursts
  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  let beatIdx = 0;
  for (let t = introSilenceSec; t < durationSec - 0.1; t += beatSec) {
    const startSample = Math.floor(t * sampleRate);
    const isDownbeat = beatIdx % 2 === 0;

    // Kick on beats 1 & 3 (low-frequency pitch-swept pulse), snare burst on 2 & 4
    const hitLen = Math.floor(sampleRate * 0.09);
    for (let i = 0; i < hitLen && startSample + i < totalSamples; i++) {
      const env = Math.exp(-i / (sampleRate * 0.025));
      if (isDownbeat) {
        const freq = 110 * Math.exp(-i / (sampleRate * 0.03)) + 45;
        pcm[startSample + i]! += Math.sin((2 * Math.PI * freq * i) / sampleRate) * env * 0.9;
      } else {
        const body = Math.sin((2 * Math.PI * 190 * i) / sampleRate) * env * 0.45;
        const snap = nextRand() * Math.exp(-i / (sampleRate * 0.015)) * 0.65;
        pcm[startSample + i]! += body + snap;
      }
    }

    // Add softer eighth-note hi-hat subdivision on the "&" of the beat
    const offbeatSample = Math.floor((t + beatSec * 0.5) * sampleRate);
    const hatLen = Math.floor(sampleRate * 0.03);
    for (let i = 0; i < hatLen && offbeatSample + i < totalSamples; i++) {
      const env = Math.exp(-i / (sampleRate * 0.007));
      // Simple high-pass character via alternating sign noise
      const h = (i % 2 === 0 ? 1 : -1) * nextRand();
      pcm[offbeatSample + i]! += h * env * 0.28;
    }

    beatIdx += 1;
  }

  return pcm;
}

function synthesizeMelodicChordPulse(
  bpm: number,
  durationSec: number,
  sampleRate = 11025,
): Float32Array {
  const totalSamples = Math.floor(durationSec * sampleRate);
  const pcm = new Float32Array(totalSamples);
  const beatSec = 60 / bpm;
  const chords = [
    [220, 261.63, 329.63],
    [174.61, 220, 261.63],
    [196, 246.94, 293.66],
    [164.81, 196, 246.94],
  ];

  let beatIdx = 0;
  for (let t = 0; t < durationSec - 0.1; t += beatSec) {
    const chord = chords[beatIdx % chords.length]!;
    const startSample = Math.floor(t * sampleRate);
    const noteLen = Math.floor(beatSec * sampleRate * 0.9);
    for (let i = 0; i < noteLen && startSample + i < totalSamples; i++) {
      const attack = Math.min(1, i / (sampleRate * 0.012));
      const decay = Math.exp(-i / (sampleRate * 0.18));
      let sig = 0;
      for (const f of chord) {
        sig += Math.sin((2 * Math.PI * f * i) / sampleRate);
      }
      pcm[startSample + i]! += (sig / chord.length) * attack * decay * 0.7;
    }
    beatIdx += 1;
  }

  return pcm;
}

describe('tempoEstimator DSP pipeline', () => {
  it('estimates accurate BPM across varied multi-instrument drum grooves', () => {
    for (const targetBpm of [84, 120, 145, 174]) {
      const pcm = synthesizeDrumGroove(targetBpm, 18);
      const res = analyzeTempoFromPcm({ monoPcm: pcm, sampleRate: 11025 });
      const closeDirect = Math.abs(res.primaryBpm - targetBpm) <= 2.5;
      const closeOctave =
        Math.abs(res.doubleTimeBpm - targetBpm) <= 3 ||
        Math.abs(res.halfTimeBpm - targetBpm) <= 2;

      expect(closeDirect || closeOctave).toBe(true);
      if (targetBpm === 120) {
        expect(Math.abs(res.primaryBpm - 120)).toBeLessThanOrEqual(1.5);
        expect(res.confidence).toBeGreaterThan(0.5);
      }
    }
  });

  it('handles melodic non-percussive harmonic pulses', () => {
    const pcm = synthesizeMelodicChordPulse(105, 16);
    const res = analyzeTempoFromPcm({ monoPcm: pcm, sampleRate: 11025 });
    expect(Math.abs(res.primaryBpm - 105)).toBeLessThanOrEqual(2);
    expect(res.confidenceLevel).not.toBe('low');
  });

  it('handles a long silent intro before the rhythm enters', () => {
    const pcm = synthesizeDrumGroove(128, 22, 11025, 4.5);
    const res = analyzeTempoFromPcm({ monoPcm: pcm, sampleRate: 11025 });
    expect(Math.abs(res.primaryBpm - 128)).toBeLessThanOrEqual(2);
    expect(res.warnings.some((w) => w.toLowerCase().includes('intro'))).toBe(true);
  });

  it('reports silent audio gracefully with zero confidence', () => {
    const silent = new Float32Array(11025 * 5);
    const res = analyzeTempoFromPcm({ monoPcm: silent, sampleRate: 11025 });
    expect(res.primaryBpm).toBe(0);
    expect(res.confidence).toBe(0);
    expect(res.confidenceLevel).toBe('low');
    expect(res.warnings.length).toBeGreaterThan(0);
  });
});
