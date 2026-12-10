import {
  computeNormalizedAutocorrelation,
  isOctaveRelatedBpm,
  sampleCurveLinear,
} from '../../../shared/audio/periodicity';
import type { LiveDetectorConfig, LiveDetectorSnapshot, LiveFrameInput } from '../types/liveDetector';

const MAX_WINDOW_SECONDS = 10;
const MIN_ESTABLISH_SECONDS = 3.5;
const ESTIMATE_INTERVAL_SECONDS = 0.35;
const INTERNAL_FRAME_RATE = 86;
const INTERNAL_FRAME_SECONDS = 1 / INTERNAL_FRAME_RATE;
const SIGNAL_ACTIVE_RMS = 0.0045;

interface EnvelopeFrame {
  timeSec: number;
  rms: number;
  residual: number;
  onset: number;
}

interface Onset { timeSec: number; weight: number }
interface WindowEstimate { bpm: number; score: number }
interface TempoCandidate { bpm: number; score: number; periodicity: number; phase: number }

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/** Avoid averaging a 120 / 240 BPM ambiguity into an invalid 180 BPM result. */
function selectTempoMode(estimates: readonly WindowEstimate[]): { bpm: number; count: number; share: number } | null {
  if (estimates.length === 0) return null;
  let best: { bpm: number; count: number; weight: number } | null = null;
  for (const seed of estimates) {
    const members = estimates.filter(
      (candidate) => Math.abs(candidate.bpm - seed.bpm) / Math.max(seed.bpm, 1) <= 0.045,
    );
    const weight = members.reduce((sum, candidate) => sum + candidate.score, 0);
    if (!best || members.length > best.count || (members.length === best.count && weight > best.weight)) {
      best = {
        bpm: members.reduce((sum, candidate) => sum + candidate.bpm * candidate.score, 0) /
          Math.max(weight, 1e-6),
        count: members.length,
        weight,
      };
    }
  }
  return best ? { bpm: best.bpm, count: best.count, share: best.count / estimates.length } : null;
}

export class LiveTempoTracker {
  private config: LiveDetectorConfig;
  private frames: EnvelopeFrame[] = [];
  private onsets: Onset[] = [];
  private recentWindowEstimates: WindowEstimate[] = [];
  private lastInput: LiveFrameInput | null = null;
  private nextFrameTime: number | null = null;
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
    this.onsets = [];
    this.recentWindowEstimates = [];
    this.lastInput = null;
    this.nextFrameTime = null;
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
    if (!this.lastInput || frame.timeSec <= this.lastInput.timeSec) {
      this.lastInput = frame;
      this.nextFrameTime = frame.timeSec + INTERNAL_FRAME_SECONDS;
      return this.consumeFixedFrame(frame);
    }

    const previous = this.lastInput;
    let snapshot = this.currentSnapshot(
      frame.timeSec,
      clamp01(Math.log10(1 + frame.rms * 45) / 1.4),
      frame.rms > Math.max(SIGNAL_ACTIVE_RMS, this.noiseFloorRms * 1.45),
    );
    while (this.nextFrameTime !== null && this.nextFrameTime <= frame.timeSec) {
      const ratio = (this.nextFrameTime - previous.timeSec) / (frame.timeSec - previous.timeSec);
      snapshot = this.consumeFixedFrame({
        timeSec: this.nextFrameTime,
        rms: previous.rms + (frame.rms - previous.rms) * ratio,
        flux: previous.flux + (frame.flux - previous.flux) * ratio,
      });
      this.nextFrameTime += INTERNAL_FRAME_SECONDS;
    }
    this.lastInput = frame;
    return snapshot;
  }

  private consumeFixedFrame(frame: LiveFrameInput): LiveDetectorSnapshot {
    const { rms, flux, timeSec } = frame;
    const cutoffTime = timeSec - MAX_WINDOW_SECONDS;
    const compressedFlux = Math.max(0, Math.log1p(Math.max(0, flux)));
    const boundedFlux = Math.min(compressedFlux, this.noiseFloorFlux + 0.012);
    this.noiseFloorFlux = this.noiseFloorFlux * 0.975 + boundedFlux * 0.025;
    this.noiseFloorRms = this.noiseFloorRms * 0.985 +
      Math.min(rms, this.noiseFloorRms * 3 + 0.008) * 0.015;
    const residual = Math.max(0, compressedFlux - this.noiseFloorFlux);

    this.frames.push({ timeSec, rms, residual, onset: 0 });
    while (this.frames.length > 0 && this.frames[0]!.timeSec < cutoffTime) this.frames.shift();
    while (this.onsets.length > 0 && this.onsets[0]!.timeSec < cutoffTime) this.onsets.shift();

    const signalLevel = clamp01(Math.log10(1 + rms * 45) / 1.4);
    const isSignalActive = rms > Math.max(SIGNAL_ACTIVE_RMS, this.noiseFloorRms * 1.45);
    if (isSignalActive && this.firstActiveTime === null) this.firstActiveTime = timeSec;

    const sensitivity = Math.max(0.1, Math.min(0.95, this.config.sensitivity));
    const thresholdMult = 2.65 - sensitivity * 1.9;
    const onsetThreshold = Math.max(0.005, this.noiseFloorFlux * (thresholdMult - 0.45) + 0.0025);
    const minRefractorySec = (60 / Math.max(60, this.config.maxBpm)) * 0.45;
    let triggeredPulse = false;

    // Confirm a local maximum one frame late, rejecting reverb tails and double-hit chatter.
    if (this.frames.length >= 3) {
      const peak = this.frames[this.frames.length - 2]!;
      const before = this.frames[this.frames.length - 3]!;
      const after = this.frames[this.frames.length - 1]!;
      if (
        peak.rms > Math.max(SIGNAL_ACTIVE_RMS, this.noiseFloorRms * 1.45) &&
        peak.residual > before.residual && peak.residual >= after.residual &&
        peak.residual >= onsetThreshold && peak.timeSec - this.lastOnsetTime >= minRefractorySec
      ) {
        const weight = clamp01((peak.residual - onsetThreshold) / Math.max(onsetThreshold * 5, 0.02));
        peak.onset = Math.max(0.2, weight);
        this.onsets.push({ timeSec: peak.timeSec, weight: peak.onset });
        this.lastOnsetTime = peak.timeSec;
        this.activeOnsets += 1;
        this.lastPulseUntil = peak.timeSec + 0.11;
        triggeredPulse = true;
      }
    }

    const onsetPulse = triggeredPulse || timeSec <= this.lastPulseUntil;
    const activeSeconds = this.firstActiveTime === null ? 0 : Math.max(0, timeSec - this.firstActiveTime);
    if (!isSignalActive && timeSec - this.lastOnsetTime > 4.2 && this.smoothedBpm !== null) {
      this.recentWindowEstimates = [];
      this.smoothedBpm = null;
      this.confidence = 0;
      this.activeOnsets = 0;
      this.firstActiveTime = null;
    }
    if (
      this.frames.length >= 120 && activeSeconds >= MIN_ESTABLISH_SECONDS && this.activeOnsets >= 5 &&
      timeSec - this.lastEstimateTime >= ESTIMATE_INTERVAL_SECONDS
    ) {
      this.lastEstimateTime = timeSec;
      this.estimateFromWindow();
    }
    return this.currentSnapshot(timeSec, signalLevel, isSignalActive, onsetPulse, activeSeconds);
  }

  private currentSnapshot(
    timeSec: number,
    signalLevel = 0,
    isSignalActive = false,
    onsetPulse = timeSec <= this.lastPulseUntil,
    activeSeconds = this.firstActiveTime === null ? 0 : Math.max(0, timeSec - this.firstActiveTime),
  ): LiveDetectorSnapshot {
    const status: LiveDetectorSnapshot['status'] = this.smoothedBpm !== null && this.confidence >= 0.45
      ? 'locked'
      : isSignalActive || activeSeconds > 0
        ? activeSeconds >= MIN_ESTABLISH_SECONDS * 0.45 ? 'establishing' : 'listening'
        : 'listening';
    return {
      status,
      bpm: this.smoothedBpm === null ? null : Math.round(this.smoothedBpm),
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
    if (n < 80 || this.onsets.length < 5) return;
    const spanSec = this.frames[n - 1]!.timeSec - this.frames[0]!.timeSec;
    if (spanSec < MIN_ESTABLISH_SECONDS) return;

    const env = new Float32Array(n);
    let energyCheck = 0;
    for (let i = 0; i < n; i++) {
      const previous = i > 0 ? this.frames[i - 1]!.residual : this.frames[i]!.residual;
      const current = this.frames[i]!.residual;
      const next = i + 1 < n ? this.frames[i + 1]!.residual : current;
      const value = previous * 0.2 + current * 0.6 + next * 0.2;
      env[i] = value;
      energyCheck += value * value;
    }
    if (energyCheck < 1e-7) {
      this.confidence *= 0.7;
      return;
    }

    const minBpm = Math.max(35, this.config.minBpm);
    const maxBpm = Math.max(minBpm + 1, this.config.maxBpm);
    const maxLag = Math.min(n - 16, Math.ceil((INTERNAL_FRAME_RATE * 60) / (minBpm * 0.5)));
    const acf = computeNormalizedAutocorrelation(env, maxLag, 24);
    const candidates: TempoCandidate[] = [];
    for (let bpm = minBpm; bpm <= maxBpm; bpm += 1) {
      const lag = (INTERNAL_FRAME_RATE * 60) / bpm;
      const a1 = sampleCurveLinear(acf, lag);
      const a2 = lag * 2 < acf.length ? sampleCurveLinear(acf, lag * 2) : 0;
      const a3 = lag * 3 < acf.length ? sampleCurveLinear(acf, lag * 3) : 0;
      const periodicity = Math.max(0, 0.72 * a1 + 0.2 * a2 + 0.08 * a3);
      const phase = this.phaseCoherence(bpm);
      // At half-time, alternating onsets land 180 degrees apart and coherence falls.
      const score = 0.52 * periodicity + 0.42 * phase + 0.06 * clamp01(this.onsets.length / 8);
      candidates.push({ bpm, score, periodicity, phase });
    }
    const best = candidates.reduce<TempoCandidate | null>(
      (winner, candidate) => !winner || candidate.score > winner.score ? candidate : winner,
      null,
    );
    if (!best || best.periodicity < 0.12 || best.score < 0.3) {
      this.confidence *= 0.75;
      return;
    }

    const runnerUpScore = candidates.reduce((runnerUp, candidate) =>
      !isOctaveRelatedBpm(candidate.bpm, best.bpm) ? Math.max(runnerUp, candidate.score) : runnerUp,
    0);
    this.recentWindowEstimates.push({ bpm: best.bpm, score: best.score });
    if (this.recentWindowEstimates.length > 7) this.recentWindowEstimates.shift();
    const mode = selectTempoMode(this.recentWindowEstimates);
    if (!mode) return;

    const acfClarity = clamp01(best.periodicity / 0.5);
    const separation = clamp01((best.score - runnerUpScore) / Math.max(best.score, 1e-6) * 2.2);
    this.confidence = clamp01(
      0.28 * acfClarity + 0.27 * clamp01(best.phase) + 0.27 * mode.share + 0.18 * separation,
    );
    if (mode.count < 2) return;
    if (this.smoothedBpm === null) {
      this.smoothedBpm = mode.bpm;
      return;
    }

    const difference = Math.abs(mode.bpm - this.smoothedBpm) / this.smoothedBpm;
    const octaveJump = isOctaveRelatedBpm(mode.bpm, this.smoothedBpm) && difference > 0.12;
    // A weak window cannot make an established lock reinterpret the beat as half/double-time.
    if (octaveJump && (mode.count < 4 || mode.share < 0.65)) return;
    const alpha = difference > 0.12 && mode.count >= 3 ? 0.62 : 0.3;
    this.smoothedBpm = this.smoothedBpm * (1 - alpha) + mode.bpm * alpha;
  }

  private phaseCoherence(bpm: number): number {
    const period = 60 / bpm;
    const cutoff = this.frames[this.frames.length - 1]!.timeSec - 7;
    let cosine = 0;
    let sine = 0;
    let total = 0;
    for (const onset of this.onsets) {
      if (onset.timeSec < cutoff) continue;
      const angle = 2 * Math.PI * onset.timeSec / period;
      cosine += onset.weight * Math.cos(angle);
      sine += onset.weight * Math.sin(angle);
      total += onset.weight;
    }
    return total > 0 ? Math.sqrt(cosine * cosine + sine * sine) / total : 0;
  }
}
