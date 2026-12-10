import type { ConfidenceLevel } from '../../../shared/types/app';

export interface TempoCandidate {
  bpm: number;
  score: number;
  relativeStrength: number;
}

export interface TempoAnalysisResult {
  primaryBpm: number;
  confidence: number;
  confidenceLevel: ConfidenceLevel;
  confidenceBreakdown: {
    periodicityStrength: number;
    candidateSeparation: number;
    sectionStability: number;
  };
  halfTimeBpm: number;
  doubleTimeBpm: number;
  candidates: TempoCandidate[];
  warnings: string[];
}

export type AnalyzerProgressStage =
  | 'decoding'
  | 'preprocessing'
  | 'onsets'
  | 'periodicity'
  | 'complete';

export interface AnalyzerProgressEvent {
  stage: AnalyzerProgressStage;
  progress: number;
  message: string;
}

export interface DecodedAudioSummary {
  monoPcm: Float32Array;
  sampleRate: number;
  durationSeconds: number;
  channels: number;
  originalSampleRate: number;
}
