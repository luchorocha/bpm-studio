import type {
  TapIntervalSample,
  TapTempoConfig,
  TapTempoState,
  TempoMultiplier,
} from '../types/tapTempo';

export const DEFAULT_TAP_CONFIG: TapTempoConfig = {
  minBpm: 30,
  maxBpm: 300,
  inactivityResetMs: 2500,
  windowSize: 12,
};

const BOUNCE_FLOOR_MS = 85;

export function createInitialTapState(multiplier: TempoMultiplier = 1): TapTempoState {
  return {
    timestamps: [],
    recentIntervals: [],
    tapCount: 0,
    measuredBpm: null,
    displayedBpm: null,
    multiplier,
    lastTapAt: null,
    lastIgnoredReason: null,
    stability: 'idle',
  };
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid]!;
  }
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function applyMultiplier(measuredBpm: number | null, multiplier: TempoMultiplier): number | null {
  if (measuredBpm === null) return null;
  return Math.round(measuredBpm * multiplier * 10) / 10;
}

/**
 * Detects a deliberate tempo shift when the latest 3 intervals consistently
 * diverge from the earlier window by > 18% while staying consistent with each other.
 */
function hasTempoShifted(intervals: number[]): boolean {
  if (intervals.length < 5) return false;
  const recent = intervals.slice(-3);
  const previous = intervals.slice(0, -3);
  const recentMed = median(recent);
  const prevMed = median(previous);
  if (prevMed <= 0 || recentMed <= 0) return false;

  const shiftRatio = Math.abs(recentMed - prevMed) / prevMed;
  if (shiftRatio < 0.18) return false;

  const recentSpread = Math.max(...recent.map((v) => Math.abs(v - recentMed) / recentMed));
  return recentSpread < 0.14;
}

function evaluateIntervals(
  rawIntervals: number[],
): {
  samples: TapIntervalSample[];
  measuredBpm: number | null;
  stability: TapTempoState['stability'];
} {
  if (rawIntervals.length === 0) {
    return { samples: [], measuredBpm: null, stability: 'collecting' };
  }

  // If the user clearly switched to a new tempo over the last 3 taps, drop stale history.
  const activeIntervals = hasTempoShifted(rawIntervals) ? rawIntervals.slice(-3) : rawIntervals;

  if (activeIntervals.length === 1) {
    const only = activeIntervals[0]!;
    return {
      samples: [{ intervalMs: only, instantBpm: 60000 / only, accepted: true }],
      measuredBpm: 60000 / only,
      stability: 'collecting',
    };
  }

  const med = median(activeIntervals);
  const deviations = activeIntervals.map((val) => Math.abs(val - med));
  const mad = median(deviations);
  // Tolerance protects steady taps (when MAD ≈ 0) while rejecting double-taps / missed beats.
  const tolerance = Math.max(med * 0.18, mad * 2.5, 18);

  const samples: TapIntervalSample[] = activeIntervals.map((intervalMs) => {
    const isOutlier = Math.abs(intervalMs - med) > tolerance;
    return {
      intervalMs,
      instantBpm: 60000 / intervalMs,
      accepted: !isOutlier,
      ...(isOutlier ? { reason: 'outlier' as const } : {}),
    };
  });

  const inliers = samples.filter((s) => s.accepted).map((s) => s.intervalMs);
  const used = inliers.length > 0 ? inliers : activeIntervals;
  const meanInterval = used.reduce((sum, val) => sum + val, 0) / used.length;
  const measuredBpm = 60000 / meanInterval;

  const maxRelDev = Math.max(...used.map((v) => Math.abs(v - med) / med));
  const stability: TapTempoState['stability'] =
    used.length < 3 ? 'collecting' : maxRelDev <= 0.08 ? 'steady' : 'variable';

  return { samples, measuredBpm, stability };
}

export function registerTap(
  state: TapTempoState,
  timestampMs: number,
  config: TapTempoConfig = DEFAULT_TAP_CONFIG,
): TapTempoState {
  const minIntervalMs = 60000 / config.maxBpm;
  const maxIntervalMs = 60000 / config.minBpm;

  // Automatic reset after inactivity timeout.
  if (state.lastTapAt !== null && timestampMs - state.lastTapAt > config.inactivityResetMs) {
    return {
      ...createInitialTapState(state.multiplier),
      timestamps: [timestampMs],
      tapCount: 1,
      lastTapAt: timestampMs,
      stability: 'collecting',
    };
  }

  if (state.timestamps.length === 0 || state.lastTapAt === null) {
    return {
      ...state,
      timestamps: [timestampMs],
      recentIntervals: [],
      tapCount: 1,
      lastTapAt: timestampMs,
      lastIgnoredReason: null,
      stability: 'collecting',
    };
  }

  const delta = timestampMs - state.lastTapAt;

  // Ignore accidental micro-bounces completely.
  if (delta < BOUNCE_FLOOR_MS) {
    return state;
  }

  if (delta < minIntervalMs) {
    return {
      ...state,
      lastIgnoredReason: 'too-fast',
    };
  }

  if (delta > maxIntervalMs) {
    return {
      ...createInitialTapState(state.multiplier),
      timestamps: [timestampMs],
      tapCount: 1,
      lastTapAt: timestampMs,
      lastIgnoredReason: 'too-slow',
      stability: 'collecting',
    };
  }

  const nextTimestamps = [...state.timestamps, timestampMs].slice(-(config.windowSize + 1));
  const rawIntervals: number[] = [];
  for (let i = 1; i < nextTimestamps.length; i++) {
    rawIntervals.push(nextTimestamps[i]! - nextTimestamps[i - 1]!);
  }

  // If a deliberate tempo shift dropped older history, trim timestamps to match.
  const effectiveTimestamps = hasTempoShifted(rawIntervals)
    ? nextTimestamps.slice(-4)
    : nextTimestamps;

  const effectiveIntervals: number[] = [];
  for (let i = 1; i < effectiveTimestamps.length; i++) {
    effectiveIntervals.push(effectiveTimestamps[i]! - effectiveTimestamps[i - 1]!);
  }

  const evaluated = evaluateIntervals(effectiveIntervals);
  const measuredBpm =
    evaluated.measuredBpm !== null
      ? Math.min(config.maxBpm, Math.max(config.minBpm, Math.round(evaluated.measuredBpm * 10) / 10))
      : null;

  return {
    ...state,
    timestamps: effectiveTimestamps,
    recentIntervals: evaluated.samples,
    tapCount: state.tapCount + 1,
    measuredBpm,
    displayedBpm: applyMultiplier(measuredBpm, state.multiplier),
    lastTapAt: timestampMs,
    lastIgnoredReason: null,
    stability: evaluated.stability,
  };
}

export function setTapMultiplier(
  state: TapTempoState,
  multiplier: TempoMultiplier,
): TapTempoState {
  return {
    ...state,
    multiplier,
    displayedBpm: applyMultiplier(state.measuredBpm, multiplier),
  };
}

export function resetTapTempo(state: TapTempoState): TapTempoState {
  return createInitialTapState(state.multiplier);
}
