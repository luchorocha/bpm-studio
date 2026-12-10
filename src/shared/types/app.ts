export type ModuleId = 'analyzer' | 'live' | 'tap' | 'metronome';

export type ThemeMode = 'dark' | 'light';

export type ConfidenceLevel = 'low' | 'medium' | 'high';

export interface AnalyzerHistoryEntry {
  id: string;
  fileName: string;
  durationSeconds: number;
  bpm: number;
  confidence: number;
  confidenceLevel: ConfidenceLevel;
  analyzedAt: number;
}

export interface TapTempoSettings {
  minBpm: number;
  maxBpm: number;
  inactivityResetMs: number;
}

export interface LiveDetectorSettings {
  minBpm: number;
  maxBpm: number;
  sensitivity: number;
}

export interface MetronomePersistedConfig {
  bpm: number;
  timeSignatureId: string;
  subdivision: 'quarter' | 'eighth' | 'sixteenth' | 'triplet';
  soundType: 'high-click' | 'low-click' | 'woodblock' | 'electronic' | 'soft-perc';
  volume: number;
  accents: boolean[];
  compoundGrouping: 'dotted-quarter' | 'eighth';
  countInMeasures: number;
  fixedMeasures: number | null;
}

export interface AppPreferences {
  theme: ThemeMode;
  lastModule: ModuleId;
  lastBpm: number;
  tapTempo: TapTempoSettings;
  liveDetector: LiveDetectorSettings;
  metronome: MetronomePersistedConfig;
  recentAnalyses: AnalyzerHistoryEntry[];
}
