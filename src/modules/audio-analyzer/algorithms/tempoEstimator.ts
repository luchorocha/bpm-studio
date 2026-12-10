import { computeMagnitudeSpectrum, createHannWindow } from '../../../shared/audio/fft';
import {
  computeNormalizedAutocorrelation,
  isOctaveRelatedBpm,
  sampleCurveLinear,
} from '../../../shared/audio/periodicity';
import type { ConfidenceLevel } from '../../../shared/types/app';
import type {
  AnalyzerProgressEvent,
  TempoAnalysisResult,
  TempoCandidate,
} from '../types/analyzer';

const TARGET_ANALYSIS_SAMPLE_RATE = 11025;
const FFT_SIZE = 1024;
const HOP_SIZE = 128;
const MIN_SEARCH_BPM = 50;
const MAX_SEARCH_BPM = 200;

export interface AnalysisInput {
  monoPcm: Float32Array;
  sampleRate: number;
  onProgress?: (event: AnalyzerProgressEvent) => void;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

/**
 * Removes DC offset and normalizes peak/RMS so quiet and loud recordings behave consistently.
 * Trims leading and trailing near-silence beyond 0.5s padding.
 */
export function preprocessSignal(
  pcm: Float32Array,
  sampleRate: number,
): { samples: Float32Array; sampleRate: number; isSilent: boolean; hasQuietIntro: boolean } {
  if (pcm.length === 0) {
    return { samples: new Float32Array(0), sampleRate, isSilent: true, hasQuietIntro: false };
  }

  // Downsample if input sample rate is substantially higher than 11025 Hz.
  let working = pcm;
  let workingRate = sampleRate;
  if (sampleRate > TARGET_ANALYSIS_SAMPLE_RATE * 1.25) {
    const ratio = sampleRate / TARGET_ANALYSIS_SAMPLE_RATE;
    const outLen = Math.floor(pcm.length / ratio);
    const decimated = new Float32Array(outLen);
    // Boxcar pre-filter over each decimation window to limit aliasing.
    for (let i = 0; i < outLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(pcm.length, Math.floor((i + 1) * ratio));
      let acc = 0;
      for (let j = start; j < end; j++) {
        acc += pcm[j]!;
      }
      decimated[i] = acc / Math.max(1, end - start);
    }
    working = decimated;
    workingRate = sampleRate / ratio;
  }

  // Compute mean and peak
  let sum = 0;
  for (let i = 0; i < working.length; i++) {
    sum += working[i]!;
  }
  const mean = sum / working.length;

  let peak = 0;
  let energy = 0;
  const centered = new Float32Array(working.length);
  for (let i = 0; i < working.length; i++) {
    const v = working[i]! - mean;
    centered[i] = v;
    const abs = Math.abs(v);
    if (abs > peak) peak = abs;
    energy += v * v;
  }

  const rms = Math.sqrt(energy / working.length);
  if (peak < 1e-4 || rms < 5e-5) {
    return { samples: centered, sampleRate: workingRate, isSilent: true, hasQuietIntro: false };
  }

  // Normalize to unit peak
  const scale = 1 / peak;
  for (let i = 0; i < centered.length; i++) {
    centered[i] = centered[i]! * scale;
  }

  // Trim leading/trailing silence (below 2% of RMS)
  const frameWin = Math.max(128, Math.floor(workingRate * 0.1));
  const threshold = Math.max(0.015, (rms * scale) * 0.12);
  let firstActive = 0;
  let lastActive = centered.length;

  for (let start = 0; start < centered.length; start += frameWin) {
    const end = Math.min(centered.length, start + frameWin);
    let winSum = 0;
    for (let i = start; i < end; i++) {
      winSum += centered[i]! * centered[i]!;
    }
    if (Math.sqrt(winSum / (end - start)) > threshold) {
      firstActive = Math.max(0, start - Math.floor(workingRate * 0.25));
      break;
    }
  }

  for (let end = centered.length; end > firstActive; end -= frameWin) {
    const start = Math.max(firstActive, end - frameWin);
    let winSum = 0;
    for (let i = start; i < end; i++) {
      winSum += centered[i]! * centered[i]!;
    }
    if (Math.sqrt(winSum / (end - start)) > threshold) {
      lastActive = Math.min(centered.length, end + Math.floor(workingRate * 0.25));
      break;
    }
  }

  const hasQuietIntro = firstActive > workingRate * 2.0;
  const trimmed = centered.subarray(firstActive, lastActive);

  return {
    samples: trimmed.length >= FFT_SIZE ? trimmed : centered,
    sampleRate: workingRate,
    isSilent: false,
    hasQuietIntro,
  };
}

/**
 * Computes a multi-band log-compressed spectral flux onset strength envelope
 * with local moving-average adaptive thresholding.
 */
export function computeOnsetEnvelope(
  samples: Float32Array,
  sampleRate: number,
): { envelope: Float32Array; frameRate: number } {
  const frameRate = sampleRate / HOP_SIZE;
  if (samples.length < FFT_SIZE) {
    return { envelope: new Float32Array(0), frameRate };
  }

  const numFrames = Math.floor((samples.length - FFT_SIZE) / HOP_SIZE) + 1;
  const bins = (FFT_SIZE >> 1) + 1;
  const hann = createHannWindow(FFT_SIZE);

  const windowed = new Float32Array(FFT_SIZE);
  const real = new Float32Array(FFT_SIZE);
  const imag = new Float32Array(FFT_SIZE);
  const mag = new Float32Array(bins);
  const prevLogMag = new Float32Array(bins);
  const rawFlux = new Float32Array(numFrames);

  const hzPerBin = sampleRate / FFT_SIZE;
  const lowMaxBin = Math.min(bins - 1, Math.round(250 / hzPerBin));
  const midMaxBin = Math.min(bins - 1, Math.round(2000 / hzPerBin));

  for (let f = 0; f < numFrames; f++) {
    const offset = f * HOP_SIZE;
    for (let i = 0; i < FFT_SIZE; i++) {
      windowed[i] = samples[offset + i]! * hann[i]!;
    }

    computeMagnitudeSpectrum(windowed, real, imag, mag);

    let lowFlux = 0;
    let midFlux = 0;
    let highFlux = 0;

    for (let b = 1; b < bins; b++) {
      const logVal = Math.log(1 + 12 * mag[b]!);
      const diff = logVal - prevLogMag[b]!;
      prevLogMag[b] = logVal;

      if (diff > 0) {
        if (b <= lowMaxBin) lowFlux += diff;
        else if (b <= midMaxBin) midFlux += diff;
        else highFlux += diff;
      }
    }

    const normLow = lowFlux / Math.max(1, lowMaxBin);
    const normMid = midFlux / Math.max(1, midMaxBin - lowMaxBin);
    const normHigh = highFlux / Math.max(1, bins - 1 - midMaxBin);

    rawFlux[f] = 0.45 * normLow + 0.35 * normMid + 0.2 * normHigh;
  }

  // Adaptive local mean subtraction + half-wave rectification
  const halfWin = Math.max(4, Math.round(frameRate * 0.25));
  const envelope = new Float32Array(numFrames);

  // Prefix sums for O(N) moving average
  const prefix = new Float64Array(numFrames + 1);
  for (let i = 0; i < numFrames; i++) {
    prefix[i + 1] = prefix[i]! + rawFlux[i]!;
  }

  let maxVal = 0;
  for (let i = 0; i < numFrames; i++) {
    const lo = Math.max(0, i - halfWin);
    const hi = Math.min(numFrames, i + halfWin + 1);
    const localMean = (prefix[hi]! - prefix[lo]!) / (hi - lo);
    const rectified = Math.max(0, rawFlux[i]! - localMean * 0.92);
    envelope[i] = rectified;
    if (rectified > maxVal) maxVal = rectified;
  }

  if (maxVal > 0) {
    const inv = 1 / maxVal;
    for (let i = 0; i < numFrames; i++) {
      envelope[i] = envelope[i]! * inv;
    }
  }

  // Light 3-tap smoothing kernel so fractional-frame lags retain full ACF correlation
  const smoothed = new Float32Array(numFrames);
  for (let i = 0; i < numFrames; i++) {
    const prev = i > 0 ? envelope[i - 1]! : envelope[i]!;
    const curr = envelope[i]!;
    const next = i + 1 < numFrames ? envelope[i + 1]! : envelope[i]!;
    smoothed[i] = 0.25 * prev + 0.5 * curr + 0.25 * next;
  }

  return { envelope: smoothed, frameRate };
}

/**
 * Scores a continuous tempo value using harmonic autocorrelation weighting and
 * a gentle perceptual tempo prior around ~118 BPM to resolve octave ambiguities.
 */
function scoreBpmCandidate(acf: Float32Array, frameRate: number, bpm: number): {
  score: number;
  acfStrength: number;
} {
  const lag = (frameRate * 60) / bpm;
  const a1 = sampleCurveLinear(acf, lag);
  const a2 = sampleCurveLinear(acf, lag * 2);
  const a3 = sampleCurveLinear(acf, lag * 3);
  const a4 = sampleCurveLinear(acf, lag * 4);
  const aHalf = sampleCurveLinear(acf, lag * 0.5);

  const weights =
    (lag * 4 < acf.length ? 0.08 : 0) +
    (lag * 3 < acf.length ? 0.12 : 0) +
    (lag * 2 < acf.length ? 0.25 : 0) +
    0.55;

  const harmonicAcf =
    (0.55 * a1 +
      (lag * 2 < acf.length ? 0.25 * a2 : 0) +
      (lag * 3 < acf.length ? 0.12 * a3 : 0) +
      (lag * 4 < acf.length ? 0.08 * a4 : 0)) /
    weights;

  // Mild perceptual prior centered near 118 BPM (sigma = 0.72 octaves)
  const octaveDist = Math.log2(bpm / 118);
  const prior = 0.68 + 0.32 * Math.exp(-0.5 * (octaveDist / 0.72) ** 2);

  // Penalize half-tempo subharmonic when double tempo already carries strong pulse energy
  let subharmonicPenalty = 1.0;
  if (bpm < 94) {
    const peakHalf = Math.max(
      aHalf,
      sampleCurveLinear(acf, lag * 0.5 - 0.5),
      sampleCurveLinear(acf, lag * 0.5 + 0.5),
    );
    if (peakHalf >= a1 * 0.75 && peakHalf > 0.16) {
      subharmonicPenalty = 0.72;
    }
  }

  return {
    score: harmonicAcf * prior * subharmonicPenalty,
    acfStrength: a1,
  };
}

function estimateSectionStability(
  envelope: Float32Array,
  frameRate: number,
  primaryBpm: number,
): { stability: number; activeSections: number; tempoVaries: boolean } {
  const sectionFrames = Math.round(frameRate * 8);
  if (envelope.length < sectionFrames * 1.5) {
    return { stability: 0.75, activeSections: 1, tempoVaries: false };
  }

  const hopFrames = Math.max(1, Math.floor((envelope.length - sectionFrames) / 3));
  const sectionBpms: number[] = [];

  for (let start = 0; start + sectionFrames <= envelope.length; start += hopFrames) {
    const slice = envelope.subarray(start, start + sectionFrames);
    let energy = 0;
    for (let i = 0; i < slice.length; i++) energy += slice[i]! * slice[i]!;
    if (Math.sqrt(energy / slice.length) < 0.04) continue;

    const maxLag = Math.min(slice.length - 12, Math.ceil((frameRate * 60) / 40));
    const secAcf = computeNormalizedAutocorrelation(slice, maxLag);

    let bestBpm = primaryBpm;
    let bestScore = -1;
    for (let bpm = MIN_SEARCH_BPM; bpm <= MAX_SEARCH_BPM; bpm += 1) {
      const { score } = scoreBpmCandidate(secAcf, frameRate, bpm);
      if (score > bestScore) {
        bestScore = score;
        bestBpm = bpm;
      }
    }
    sectionBpms.push(bestBpm);
    if (sectionBpms.length >= 4) break;
  }

  if (sectionBpms.length <= 1) {
    return { stability: 0.72, activeSections: sectionBpms.length, tempoVaries: false };
  }

  let matches = 0;
  for (const b of sectionBpms) {
    const directDiff = Math.abs(b - primaryBpm) / primaryBpm;
    const halfDiff = Math.abs(b * 2 - primaryBpm) / primaryBpm;
    const doubleDiff = Math.abs(b * 0.5 - primaryBpm) / primaryBpm;
    if (directDiff <= 0.04) {
      matches += 1;
    } else if (halfDiff <= 0.04 || doubleDiff <= 0.04) {
      matches += 0.6;
    }
  }

  const stability = clamp01(matches / sectionBpms.length);
  const tempoVaries = stability < 0.65 && sectionBpms.length >= 2;
  return { stability, activeSections: sectionBpms.length, tempoVaries };
}

export function analyzeTempoFromPcm({
  monoPcm,
  sampleRate,
  onProgress,
}: AnalysisInput): TempoAnalysisResult {
  const warnings: string[] = [];

  onProgress?.({
    stage: 'preprocessing',
    progress: 0.15,
    message: 'Normalizing and filtering audio signal…',
  });

  const prep = preprocessSignal(monoPcm, sampleRate);
  if (prep.isSilent || prep.samples.length < FFT_SIZE * 2) {
    return {
      primaryBpm: 0,
      confidence: 0,
      confidenceLevel: 'low',
      confidenceBreakdown: {
        periodicityStrength: 0,
        candidateSeparation: 0,
        sectionStability: 0,
      },
      halfTimeBpm: 0,
      doubleTimeBpm: 0,
      candidates: [],
      warnings: ['Audio appears silent or too short to detect a reliable musical tempo.'],
    };
  }

  if (prep.hasQuietIntro) {
    warnings.push('Long quiet intro detected and trimmed before periodicity analysis.');
  }

  onProgress?.({
    stage: 'onsets',
    progress: 0.45,
    message: 'Extracting multi-band spectral flux onsets…',
  });

  const { envelope, frameRate } = computeOnsetEnvelope(prep.samples, prep.sampleRate);
  if (envelope.length < 32) {
    return {
      primaryBpm: 0,
      confidence: 0,
      confidenceLevel: 'low',
      confidenceBreakdown: {
        periodicityStrength: 0,
        candidateSeparation: 0,
        sectionStability: 0,
      },
      halfTimeBpm: 0,
      doubleTimeBpm: 0,
      candidates: [],
      warnings: ['Recording is too short for periodicity estimation.'],
    };
  }

  onProgress?.({
    stage: 'periodicity',
    progress: 0.75,
    message: 'Analyzing rhythmic periodicity and tempo candidates…',
  });

  const maxLag = Math.min(
    envelope.length - 12,
    Math.ceil((frameRate * 60) / (MIN_SEARCH_BPM * 0.48)),
  );
  const acf = computeNormalizedAutocorrelation(envelope, maxLag);

  // Coarse search at 0.5 BPM resolution
  const coarse: Array<{ bpm: number; score: number; acfStrength: number }> = [];
  for (let bpm = MIN_SEARCH_BPM; bpm <= MAX_SEARCH_BPM; bpm += 0.5) {
    const res = scoreBpmCandidate(acf, frameRate, bpm);
    coarse.push({ bpm, score: res.score, acfStrength: res.acfStrength });
  }

  // Pick local maxima from coarse curve
  const peaks: Array<{ bpm: number; score: number; acfStrength: number }> = [];
  for (let i = 1; i < coarse.length - 1; i++) {
    const prev = coarse[i - 1]!;
    const curr = coarse[i]!;
    const next = coarse[i + 1]!;
    if (curr.score >= prev.score && curr.score >= next.score && curr.score > 0.02) {
      // Fine refinement around peak at 0.1 BPM steps
      let bestFine = curr;
      for (let b = curr.bpm - 0.5; b <= curr.bpm + 0.5; b += 0.1) {
        const res = scoreBpmCandidate(acf, frameRate, b);
        if (res.score > bestFine.score) {
          bestFine = { bpm: Math.round(b * 10) / 10, ...res };
        }
      }
      peaks.push(bestFine);
    }
  }

  peaks.sort((a, b) => b.score - a.score);

  // Deduplicate peaks within ±3.5 BPM
  const distinct: Array<{ bpm: number; score: number; acfStrength: number }> = [];
  for (const p of peaks) {
    if (!distinct.some((existing) => Math.abs(existing.bpm - p.bpm) < 3.5)) {
      distinct.push(p);
    }
    if (distinct.length >= 6) break;
  }

  if (distinct.length === 0) {
    return {
      primaryBpm: 120,
      confidence: 0.05,
      confidenceLevel: 'low',
      confidenceBreakdown: {
        periodicityStrength: 0,
        candidateSeparation: 0,
        sectionStability: 0,
      },
      halfTimeBpm: 60,
      doubleTimeBpm: 240,
      candidates: [],
      warnings: [
        'No clear periodic pulse detected (ambient, arrhythmic, or rubato material).',
      ],
    };
  }

  const best = distinct[0]!;
  const primaryBpm = Math.round(best.bpm * 10) / 10;

  // Non-octave runner up measures true tempo ambiguity vs harmonic overtones
  const nonOctaveRunnerUp = distinct.find((c) => !isOctaveRelatedBpm(c.bpm, primaryBpm));
  const periodicityStrength = clamp01(best.acfStrength / 0.52);
  const candidateSeparation = nonOctaveRunnerUp
    ? clamp01(((best.score - nonOctaveRunnerUp.score) / Math.max(best.score, 1e-6)) * 2.4)
    : 0.85;

  const sectionInfo = estimateSectionStability(envelope, frameRate, primaryBpm);
  if (sectionInfo.tempoVaries) {
    warnings.push(
      'Tempo fluctuates across sections of this recording; global estimate reflects the dominant pulse.',
    );
  }

  const confidence = clamp01(
    0.45 * periodicityStrength +
      0.3 * candidateSeparation +
      0.25 * sectionInfo.stability,
  );

  if (periodicityStrength < 0.28) {
    warnings.push(
      'Weak rhythmic transients detected; check half-time / double-time alternatives or verify manually.',
    );
  }

  const confidenceLevel: ConfidenceLevel =
    confidence >= 0.65 ? 'high' : confidence >= 0.38 ? 'medium' : 'low';

  const candidates: TempoCandidate[] = distinct.slice(0, 4).map((c) => ({
    bpm: Math.round(c.bpm * 10) / 10,
    score: Math.round(c.score * 1000) / 1000,
    relativeStrength: Math.round((c.score / Math.max(best.score, 1e-6)) * 100),
  }));

  onProgress?.({
    stage: 'complete',
    progress: 1,
    message: 'Analysis complete.',
  });

  return {
    primaryBpm,
    confidence: Math.round(confidence * 100) / 100,
    confidenceLevel,
    confidenceBreakdown: {
      periodicityStrength: Math.round(periodicityStrength * 100),
      candidateSeparation: Math.round(candidateSeparation * 100),
      sectionStability: Math.round(sectionInfo.stability * 100),
    },
    halfTimeBpm: Math.round((primaryBpm / 2) * 10) / 10,
    doubleTimeBpm: Math.round(primaryBpm * 2 * 10) / 10,
    candidates,
    warnings,
  };
}
