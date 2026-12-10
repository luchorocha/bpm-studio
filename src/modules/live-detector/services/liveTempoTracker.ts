import {
  computeNormalizedAutocorrelation,
  isOctaveRelatedBpm,
  sampleCurveLinear,
} from '../../../shared/audio/periodicity';
import type {
  LiveDetectorConfig,
  LiveDetectorSnapshot,
  LiveFrameInput,
} from '../types/liveDetector';

const MAX_WINDOW_SECONDS = 10;
const MIN_ESTABLISH_SECONDS = 3.2;
const ESTIMATE_INTERVAL_SECONDS = 0.35;
const SIGNAL_ACTIVE_RMS = 0.0045;

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export class LiveTempoTracker {
  private config: LiveDetectorConfig;
  private frames: Array<{ timeSec: number; flux: number; rms: number }> = [];
  private recentWindowBpms: number[] = [];
  private noiseFloorFlux = 0.002;
  private noiseFloorRms = 0.002;
  private lastOnsetTime = -10;
  private lastEstimateTime = -10;
  private smoothedBpm: number | null = null;
  private confidence = 0;
  private activeOnsets = 0;
  private firstActiveTime: number | null = null;
  private lastPulseUntil = -1;

  constructor(config: LiveDetectorConfig) {
    this.config = config;
  }

  updateConfig(config: LiveDetectorConfig): void {
    this.config = config;
  }

  reset(): void {
    this.frames = [];
    this.recentWindowBpms = [];
    this.noiseFloorFlux = 0.002;
    this.noiseFloorRms = 0.002;
    this.lastOnsetTime = -10;
    this.lastEstimateTime = -10;
    this.smoothedBpm = null;
    this.confidence = 0;
    this.activeOnsets = 0;
    this.firstActiveTime = null;
    this.lastPulseUntil = -1;
  }

  pushFrame(frame: LiveFrameInput): LiveDetectorSnapshot {
    const { rms, flux, timeSec } = frame;
    const cutoffTime = timeSec - MAX_WINDOW_SECONDS;

    this.frames.push({ timeSec, flux, rms });
    while (this.frames.length > 0 && this.frames[0]!.timeSec < cutoffTime) {
      this.frames.shift();
    }

    // Track slow background floor for ambient noise and reverberation adaptation
    this.noiseFloorFlux = this.noiseFloorFlux * 0.97 + Math.min(flux, this.noiseFloorFlux * 4 + 0.01) * 0.03;
    this.noiseFloorRms = this.noiseFloorRms * 0.985 + Math.min(rms, this.noiseFloorRms * 3 + 0.008) * 0.015;

    const signalLevel = clamp01(Math.log10(1 + rms * 45) / 1.4);
    const isSignalActive = rms > Math.max(SIGNAL_ACTIVE_RMS, this.noiseFloorRms * 1.45);

    if (isSignalActive && this.firstActiveTime === null) {
      this.firstActiveTime = timeSec;
    }

    // Sensitivity [0.1..0.95] -> threshold multiplier [2.5 .. 0.85]
    const sens = Math.max(0.1, Math.min(0.95, this.config.sensitivity));
    const thresholdMult = 2.65 - sens * 1.9;
    const onsetThreshold = Math.max(0.003, this.noiseFloorFlux * thresholdMult + 0.0025);

    const minRefractorySec = (60 / Math.max(60, this.config.maxBpm)) * 0.72;
    let triggeredPulse = false;

    if (
      isSignalActive &&
      flux > onsetThreshold &&
      timeSec - this.lastOnsetTime >= minRefractorySec
    ) {
      this.lastOnsetTime = timeSec;
      this.activeOnsets += 1;
      this.lastPulseUntil = timeSec + 0.11;
      triggeredPulse = true;
    }

    const onsetPulse = triggeredPulse || timeSec <= this.lastPulseUntil;
    const activeSeconds =
      this.firstActiveTime !== null ? Math.max(0, timeSec - this.firstActiveTime) : 0;

    // Reset lock if audio has gone completely quiet for > 4s
    if (!isSignalActive && timeSec - this.lastOnsetTime > 4.2 && this.smoothedBpm !== null) {
      this.recentWindowBpms = [];
      this.smoothedBpm = null;
      this.confidence = 0;
      this.activeOnsets = 0;
      this.firstActiveTime = null;
    }

    if (
      this.frames.length >= 120 &&
      activeSeconds >= MIN_ESTABLISH_SECONDS &&
      this.activeOnsets >= 5 &&
      timeSec - this.lastEstimateTime >= ESTIMATE_INTERVAL_SECONDS
    ) {
      this.lastEstimateTime = timeSec;
      this.estimateFromWindow();
    }

    const status: LiveDetectorSnapshot['status'] =
      this.smoothedBpm !== null && this.confidence >= 0.45
        ? 'locked'
        : isSignalActive || activeSeconds > 0
          ? activeSeconds >= MIN_ESTABLISH_SECONDS * 0.45
            ? 'establishing'
            : 'listening'
          : 'listening';

    return {
      status,
      bpm: this.smoothedBpm !== null ? Math.round(this.smoothedBpm) : null,
      confidence: Math.round(this.confidence * 100) / 100,
      signalLevel,
      isSignalActive,
      onsetPulse,
      activeSeconds,
      errorMessage: null,
    };
  }

  private estimateFromWindow(): void {
    const n = this.frames.length;
    if (n < 80) return;

    const spanSec = this.frames[n - 1]!.timeSec - this.frames[0]!.timeSec;
    if (spanSec < MIN_ESTABLISH_SECONDS) return;

    const frameRate = (n - 1) / spanSec;
    const env = new Float32Array(n);

    // Subtract adaptive baseline and smooth slightly to tolerate jitter/reverb
    for (let i = 0; i < n; i++) {
      env[i] = Math.max(0, this.frames[i]!.flux - this.noiseFloorFlux * 0.85);
    }

    const smoothed = new Float32Array(n);
    let energyCheck = 0;
    for (let i = 0; i < n; i++) {
      const p = i > 0 ? env[i - 1]! : env[i]!;
      const c = env[i]!;
      const nx = i + 1 < n ? env[i + 1]! : env[i]!;
      const v = 0.25 * p + 0.5 * c + 0.25 * nx;
      smoothed[i] = v;
      energyCheck += v * v;
    }

    if (energyCheck < 1e-7) {
      this.confidence = Math.max(0, this.confidence * 0.7);
      return;
    }

    const minBpm = Math.max(35, this.config.minBpm);
    const maxBpm = Math.min(260, Math.max(minBpm + 10, this.config.maxBpm));
    const maxLag = Math.min(n - 16, Math.ceil((frameRate * 60) / (minBpm * 0.5)));
    const acf = computeNormalizedAutocorrelation(smoothed, maxLag, 24);

    let bestBpm = 0;
    let bestScore = -1;
    let bestAcf = 0;
    let runnerUpScore = 0;

    const candidates: Array<{ bpm: number; score: number; acf: number }> = [];

    for (let bpm = minBpm; bpm <= maxBpm; bpm += 1) {
      const lag = (frameRate * 60) / bpm;
      const a1 = sampleCurveLinear(acf, lag);
      const a2 = sampleCurveLinear(acf, lag * 2);
      const a3 = sampleCurveLinear(acf, lag * 3);
      const aHalf = Math.max(
        sampleCurveLinear(acf, lag * 0.5),
        sampleCurveLinear(acf, lag * 0.5 - 0.5),
        sampleCurveLinear(acf, lag * 0.5 + 0.5),
      );

      const weightSum = 0.6 + (lag * 2 < acf.length ? 0.25 : 0) + (lag * 3 < acf.length ? 0.15 : 0);
      const harmonic =
        (0.6 * a1 + (lag * 2 < acf.length ? 0.25 * a2 : 0) + (lag * 3 < acf.length ? 0.15 * a3 : 0)) /
        weightSum;

      const octaveDist = Math.log2(bpm / 118);
      const prior = 0.74 + 0.26 * Math.exp(-0.5 * (octaveDist / 0.72) ** 2);
      const subPenalty = bpm < 92 && aHalf >= a1 * 0.78 && aHalf > 0.18 ? 0.72 : 1.0;

      const score = harmonic * prior * subPenalty;
      candidates.push({ bpm, score, acf: a1 });

      if (score > bestScore) {
        bestScore = score;
        bestBpm = bpm;
        bestAcf = a1;
      }
    }

    if (bestBpm <= 0 || bestAcf < 0.16) {
      this.confidence = Math.max(0, this.confidence * 0.75);
      return;
    }

    for (const c of candidates) {
      if (!isOctaveRelatedBpm(c.bpm, bestBpm) && c.score > runnerUpScore) {
        runnerUpScore = c.score;
      }
    }

    this.recentWindowBpms.push(bestBpm);
    if (this.recentWindowBpms.length > 6) {
      this.recentWindowBpms.shift();
    }

    const windowMed = median(this.recentWindowBpms);
    const consistentCount = this.recentWindowBpms.filter(
      (b) => Math.abs(b - windowMed) / Math.max(1, windowMed) <= 0.045,
    ).length;
    const windowConsistency = consistentCount / this.recentWindowBpms.length;

    const acfClarity = clamp01(bestAcf / 0.45);
    const separation = clamp01(((bestScore - runnerUpScore) / Math.max(bestScore, 1e-6)) * 2.2);
    this.confidence = clamp01(0.45 * acfClarity + 0.35 * windowConsistency + 0.2 * separation);

    // Require at least 2 consistent windows before locking/updating smoothed tempo
    if (this.recentWindowBpms.length >= 2 && (consistentCount >= 2 || this.confidence >= 0.5)) {
      if (this.smoothedBpm === null) {
        this.smoothedBpm = windowMed;
      } else {
        const diffRatio = Math.abs(windowMed - this.smoothedBpm) / this.smoothedBpm;
        // Snap quickly if the median of recent windows consistently moved (> 12%), otherwise smooth
        const alpha = diffRatio > 0.12 && consistentCount >= 3 ? 0.65 : 0.28;
        this.smoothedBpm = this.smoothedBpm * (1 - alpha) + windowMed * alpha;
      }
    }
  }
}
