export type TempoMultiplier = 0.5 | 1 | 2;

export interface TapTempoConfig {
  minBpm: number;
  maxBpm: number;
  inactivityResetMs: number;
  windowSize: number;
}

export interface TapIntervalSample {
  intervalMs: number;
  instantBpm: number;
  accepted: boolean;
  reason?: 'too-fast' | 'too-slow' | 'outlier';
}

export interface TapTempoState {
  timestamps: number[];
  recentIntervals: TapIntervalSample[];
  tapCount: number;
  measuredBpm: number | null;
  displayedBpm: number | null;
  multiplier: TempoMultiplier;
  lastTapAt: number | null;
  lastIgnoredReason: 'too-fast' | 'too-slow' | null;
  stability: 'idle' | 'collecting' | 'steady' | 'variable';
}
