export type LiveDetectorStatus =
  | 'idle'
  | 'initializing'
  | 'listening'
  | 'establishing'
  | 'locked'
  | 'error';

export interface LiveFrameInput {
  rms: number;
  flux: number;
  timeSec: number;
}

export interface LiveDetectorSnapshot {
  status: LiveDetectorStatus;
  bpm: number | null;
  confidence: number;
  signalLevel: number;
  isSignalActive: boolean;
  onsetPulse: boolean;
  activeSeconds: number;
  errorMessage: string | null;
}

export interface LiveDetectorConfig {
  minBpm: number;
  maxBpm: number;
  sensitivity: number;
}
