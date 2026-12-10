export type SubdivisionMode = 'quarter' | 'eighth' | 'sixteenth' | 'triplet';

export type MetronomeSoundType =
  | 'high-click'
  | 'low-click'
  | 'woodblock'
  | 'electronic'
  | 'soft-perc';

export type CompoundGrouping = 'dotted-quarter' | 'eighth';

export interface TimeSignatureDefinition {
  id: string;
  label: string;
  numerator: number;
  denominator: 4 | 8;
  isCompound: boolean;
  beatsPerMainGroup: number;
  defaultAccents: boolean[];
}

export interface MetronomeConfig {
  bpm: number;
  timeSignatureId: string;
  subdivision: SubdivisionMode;
  soundType: MetronomeSoundType;
  volume: number;
  accents: boolean[];
  compoundGrouping: CompoundGrouping;
  countInMeasures: number;
  fixedMeasures: number | null;
}

export interface ScheduledBeatEvent {
  audioTime: number;
  measureNumber: number;
  beatIndex: number;
  subIndex: number;
  isAccent: boolean;
  isSubdivision: boolean;
  isCountIn: boolean;
}

export interface MetronomePlaybackSnapshot {
  isPlaying: boolean;
  isCountIn: boolean;
  currentMeasure: number;
  currentBeat: number;
  currentSubdivision: number;
  isAccent: boolean;
  interruptedByBrowser: boolean;
}
